module.exports = async function verifyDesktop(dir) {
    const fs = require("fs");
    const path = require("path");
    const read = (name) => fs.readFileSync(path.join(dir, name), "utf8");
    const result = {};
    const root = document.createElement("div");
    let plugin, tab;
    try {
        // Obtain the SDK from the running host without registering a plugin in its vault.
        const id = "companion-api-probe";
        const stub =
            'const sdk=require("obsidian");module.exports=class extends sdk.Plugin {onload(){this.sdk=sdk} async loadCSS(){}}';
        const api = await app.plugins.loadPluginOnce.call(
            {
                app: { appId: id, vault: { adapter: { read: async () => stub } } },
                plugins: {},
                getPluginManifest: () => ({ id, name: "API probe", dir: id, version: "1.0.0" }),
            },
            id,
        );
        const sdk = api.sdk;
        api.unload();
        result.api = sdk.apiVersion;
        const notes = new Map();
        const files = new Map();
        const adapterFiles = new Map();
        const vault = {
            configDir: "cfg",
            adapter: {
                exists: async (p) => adapterFiles.has(p),
                read: async (p) => adapterFiles.get(p),
                write: async (p, text) => {
                    adapterFiles.set(p, text);
                },
                getBasePath: () => dir,
                getFullPath: (p) => path.join(dir, p),
            },
            read: async (file) => notes.get(file.path),
            cachedRead: async (file) => notes.get(file.path),
            getAbstractFileByPath: (p) => files.get(p) ?? null,
            getFileByPath: (p) => files.get(p) ?? null,
            async create(p, text) {
                const f = { path: p, name: p, basename: "Probe", extension: "md", vault };
                files.set(p, f);
                notes.set(p, text);
                return f;
            },
            async process(f, edit) {
                notes.set(f.path, edit(notes.get(f.path)));
            },
        };
        const qa = {
            appId: id,
            setting: { refreshTabVisibility() {}, refreshSearch() {}, refreshCurrentPage() {} },
            plugins: { plugins: {}, getPlugin: () => null },
            internalPlugins: { plugins: {}, getPluginById: () => null },
            metadataCache: { isUserIgnored: () => false },
            workspace: { onLayoutReady() {} },
            vault,
        };
        const host = {
            app: qa,
            require: (name) => {
                if (name === "fs/promises") return { realpath: async (p) => p };
                if (name === "path") return path;
                throw Error("Offline desktop probe");
            },
            moment: sdk.moment,
            setInterval: setInterval.bind(window),
            clearInterval: clearInterval.bind(window),
            setTimeout: setTimeout.bind(window),
            clearTimeout: clearTimeout.bind(window),
        };
        const bundle = { exports: {} };
        new Function("module", "exports", "require", "window", read("main.js"))(
            bundle,
            bundle.exports,
            (name) => (name === "obsidian" ? sdk : require(name)),
            host,
        );
        root.style.cssText =
            "position:fixed;left:-9999px;top:0;width:670px;height:680px;overflow:auto";
        document.body.appendChild(root);
        root.createEl("style", { text: read("styles.css") });
        // Let the editor's own save finish without flushing an extra snapshot from the test.
        const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
        let saved = {
            allow_users: ["1"],
            is_custom_file: true,
            custom_file_path: "Probe.md",
            companion: { chatMemory: [{ at: 1, text: "legacy-entry", mood: "chat" }] },
        };
        const check = (ok, description) => {
            if (!ok) throw Error(description);
        };
        async function load() {
            const commands = [];
            plugin = new bundle.exports.default(qa, JSON.parse(read("manifest.json")));
            Object.assign(plugin, {
                loadData: async () => structuredClone(saved),
                saveData: async (data) => {
                    saved = structuredClone(data);
                },
                addCommand: (c) => commands.push(c.id),
                addSettingTab: (t) => {
                    tab = t;
                },
                addRibbonIcon() {},
            });
            await plugin.load();
            check(commands.length === 6, "commands");
        }
        await load();
        check(
            saved.schemaVersion === 2 &&
                !("chatMemory" in saved.companion) &&
                adapterFiles.has("cfg/plugins/telegram-companion/runtime-state.json"),
            "runtime state migration",
        );
        const el = (tab.containerEl = root.createDiv());
        tab.display();
        result.controls = el.querySelectorAll(".setting-item").length;
        check(result.controls > 45, "missing controls");
        tab.hide();
        el.empty();
        tab.update();
        check(
            tab.settingItems.some((s) => s.aliases?.includes("日界时间")),
            "search index",
        );
        for (const section of tab.settingItems) section.render(new sdk.Setting(el));
        check(el.querySelectorAll(".setting-item").length === result.controls, "settings parity");
        check(el.querySelector('input[type="password"]'), "token field");
        const binding = [...el.querySelectorAll(".setting-item")].find((row) =>
            ["Bind private user ID", "绑定私聊用户 ID"].includes(
                row.querySelector(".setting-item-name")?.textContent,
            ),
        );
        const identity = binding.querySelector("input");
        const [bind, unbind, quickBind] = binding.querySelectorAll("button");
        check(!!quickBind, "quick bind button at index 2");
        const setIdentity = (value) => {
            identity.value = value;
            identity.dispatchEvent(new Event("input", { bubbles: true }));
        };
        check(
            !Object.values(plugin.settings.privateTools).some(Boolean),
            "private tools off by default",
        );
        setIdentity("2");
        bind.click();
        await settle();
        check(!plugin.settings.privateTools.userId, "unknown id rejected");
        setIdentity("1");
        check(!plugin.settings.privateTools.userId, "binding requires confirmation");
        bind.click();
        await settle();
        check(saved.privateTools.userId === "1", "explicit binding");
        unbind.click();
        await settle();
        check(!saved.privateTools.userId, "immediate revocation");
        quickBind.click();
        await settle();
        check(
            saved.privateTools.userId === "1" && quickBind.style.display === "none",
            "quick bind",
        );
        unbind.click();
        await settle();
        check(!saved.privateTools.userId, "quick bind revocation");
        const sttInput = el.querySelector('input[placeholder="whisper-cli -f {in} -nt"]');
        check(!!sttInput, "top-level stt input");
        sttInput.value = "synthetic-stt -f {in}";
        sttInput.dispatchEvent(new Event("input", { bubbles: true }));
        await settle();
        check(
            saved.stt_command === "synthetic-stt -f {in}" && !("stt_command" in saved.companion),
            "stt persisted at root",
        );
        sttInput.value = "";
        sttInput.dispatchEvent(new Event("input", { bubbles: true }));
        await settle();
        check(saved.stt_command === "", "stt cleared");
        const input = el.querySelector('input[placeholder="00:00"]');
        check(input?.getBoundingClientRect().height, "day boundary visibility");
        for (const value of ["29:31", "04:30"]) {
            input.value = value;
            input.dispatchEvent(new Event("input", { bubbles: true }));
            check(
                plugin.settings.daily_note_time_cutoff === (value === "29:31" ? "00:00" : value),
                "boundary",
            );
            check(
                !!el.querySelector(".tg-companion-day-error") === (value === "29:31"),
                "validation",
            );
        }
        for (const value of ["openai", "anthropic", "cli"]) {
            const selector = [...el.querySelectorAll("select")].find(
                (s) =>
                    s.querySelector('option[value="cli"]') &&
                    s.querySelector('option[value="openai"]'),
            );
            selector.value = value;
            selector.dispatchEvent(new Event("change", { bubbles: true }));
            await settle();
            check(
                plugin.companion.cfg.backend === value && !selector.isConnected,
                "backend redraw",
            );
        }
        const picker = () =>
            el.querySelector('option[value="决策"],option[value="decision"]')?.parentElement;
        const selectRecipe = (index) => {
            const select = picker();
            select.selectedIndex = index;
            select.dispatchEvent(new Event("change", { bubbles: true }));
            const row = select.closest(".setting-item");
            check(
                row.querySelector(".setting-item-description").textContent.includes("{{text}}"),
                "recipe preview",
            );
            return row.querySelector("button");
        };
        check(
            plugin.settings.custom_commands.length === 0 && picker()?.options.length === 4,
            "opt-in recipes",
        );
        const words = [...picker().options].slice(1).map((o) => o.value);
        const stale = selectRecipe(1);
        const original = plugin.companion.cfg.chatWords;
        plugin.companion.cfg.chatWords = words[0];
        stale.click();
        await settle();
        check(
            stale.disabled &&
                !plugin.settings.custom_commands.length &&
                !saved.custom_commands.length,
            "conflict after preview",
        );
        const conflictText = stale
            .closest(".setting-item")
            .querySelector(".setting-item-description").textContent;
        check(
            /(?:。 记到笔记|\. Save to a note) · /.test(conflictText),
            "conflict and preview separated",
        );
        plugin.companion.cfg.chatWords = original;
        for (const [i, word] of words.entries()) {
            const add = selectRecipe(i + 1);
            check(!add.disabled && plugin.settings.custom_commands.length === i, "preview only");
            add.click();
            add.click();
            await settle();
            check(
                saved.custom_commands.length === i + 1 && saved.custom_commands[i].words === word,
                "add once",
            );
            check(selectRecipe(i + 1).disabled, "duplicate recipe");
        }
        tab.hide();
        plugin.unload();
        await load();
        result.commandRecipes = plugin.settings.custom_commands.length;
        check(result.commandRecipes === 3, "reload commands");
        check(plugin.settings.daily_note_time_cutoff === "04:30", "reload");
        Object.assign(plugin.settings, { disable_auto_reception: true, token: "synthetic" });
        await plugin.initBot();
        const bot = plugin.bot.bot;
        bot.botInfo = { id: 2, is_bot: true, username: "probe_bot", first_name: "Bot" };
        const privateReplies = [];
        let keyboard;
        bot.api.config.use(async (_, method, payload) => {
            if (method === "sendMessage" && payload.protect_content)
                privateReplies.push(payload.text);
            if (method === "sendMessage") keyboard = payload.reply_markup?.inline_keyboard;
            return { ok: true, result: { chat: { id: 1 }, message_id: privateReplies.length } };
        });
        const prompts = [];
        plugin.companion.llmFull = async (prompt) => {
            prompts.push(prompt);
            return { text: "ok", backend: "cli" };
        };
        const send = (id, text) =>
            bot.handleUpdate({
                update_id: id,
                message: {
                    message_id: id,
                    date: Math.floor(Date.now() / 1000),
                    from: { id, is_bot: false, first_name: "Test" },
                    chat: { type: "private", id },
                    text,
                },
            });
        const privateNames = ["recall", "assess", "reviewweek", "reed", "pending"];
        const searchKeys = tab
            .getSettingDefinitions()
            .find((s) => s.aliases?.includes("Agent Deck")).aliases;
        check(
            JSON.stringify(searchKeys.filter((k) => /^[a-z0-9_]+$/.test(k))) ===
                JSON.stringify(privateNames),
            "private search follows installed commands",
        );
        for (const command of privateNames) await send(1, "/" + command + " synthetic");
        check(!notes.size && !prompts.length, "private commands before binding");
        const cfg = plugin.settings.privateTools;
        Object.assign(cfg, { userId: "1", journal: true, weekly: true, assess: true });
        const daily = {
            enabled: true,
            instance: { options: { folder: "Daily", format: "YYYY-MM-DD", template: "" } },
        };
        qa.internalPlugins.plugins["daily-notes"] = daily;
        qa.internalPlugins.getPluginById = (name) => (name === "daily-notes" ? daily : null);
        const today = plugin.companion.journal.dayAt().format("[Daily/]YYYY-MM-DD[.md]");
        Object.assign(
            await vault.create(today, "---\nprivate: false\n---\n- #decision Atlas chosen"),
            { stat: { size: 64 } },
        );
        for (const feed of ["agentDeck", "nowledge", "reed", "pending"]) {
            const name = feed + ".json";
            cfg[feed] = name;
            const snapshot = {
                version: 1,
                hitIds: ["d1"],
                questions: ["other example"],
                source: feed,
                audience: "1",
                revoked: false,
                refreshedAt: new Date().toISOString(),
                expiresAt: new Date(Date.now() + 60000).toISOString(),
                items: [
                    {
                        id: "d1",
                        ref: "entry1",
                        project: feed === "nowledge" ? "Other" : "Atlas",
                        date: "2024-05-19",
                        approved: true,
                        visibility: "shared",
                        revoked: false,
                        state: feed === "pending" ? "awaiting_decision" : "active",
                        excerpt: "Atlas " + feed + " example",
                    },
                ],
            };
            Object.assign(await vault.create(name, JSON.stringify(snapshot)), {
                extension: "json",
                stat: { size: 500 },
            });
        }
        for (const name of privateNames) await send(1, "/" + name + " Atlas");
        check(privateReplies.length === 5 && !prompts.length, "private requests remain local");
        for (const [i, fragment] of [
            "Atlas chosen",
            "Atlas",
            "Atlas chosen",
            "reed example",
            "pending example",
        ].entries())
            check(privateReplies[i].includes(fragment), "private command " + privateNames[i]);
        result.privateCommands = privateReplies.length;
        check(privateReplies[0].includes("agentDeck example"), "authorized memory");
        await send(1, "/recall Other example");
        check(privateReplies.at(-1).includes("nowledge example"), "approved fallback question");
        plugin.settings.custom_file_path = "Bookmark.md";
        await send(1, "/assess @Atlas demo claim");
        const tap = async (action) => {
            const data = keyboard
                .flat()
                .find((k) => k.callback_data.startsWith("pv|" + action + "|")).callback_data;
            const update = {
                update_id: 101,
                callback_query: {
                    id: "callback",
                    data,
                    chat_instance: "probe",
                    message: {
                        message_id: privateReplies.length,
                        date: Math.floor(Date.now() / 1000),
                        from: bot.botInfo,
                        chat: { type: "private", id: 1 },
                    },
                    from: { id: 1, is_bot: false, first_name: "Test" },
                },
            };
            await bot.handleUpdate(update);
            if (action === "confirm") await bot.handleUpdate(update);
        };
        await tap("save");
        check(!notes.has("Bookmark.md"), "no write during preview");
        await tap("confirm");
        check(
            notes.get("Bookmark.md")?.split("demo claim").length === 2,
            "single confirmed bookmark",
        );
        plugin.settings.custom_file_path = "Probe.md";
        cfg.userId = "";
        plugin.bot.queries.invalidate();
        await send(9, "ignored");
        await send(1, "recorded");
        await send(1, "/chat");
        check(plugin.companion.chat.chatActive() === "explicit", "chat");
        check(notes.get("Probe.md") === "recorded", "record");
        await send(1, words[0] + " Atlas");
        const recorded = notes.get("Probe.md");
        check(
            recorded.startsWith("recorded\n- #") && recorded.endsWith(" Atlas"),
            "decision in chat",
        );
        check(!prompts.length, "capture without model");
        await send(1, words[1] + " Atlas");
        await send(1, words[2] + " 15 min");
        check(
            prompts.length === 2 && prompts[0].includes("Atlas") && prompts[1].includes("15 min"),
            "recipe questions",
        );
        await bot.init().catch(() => {});
        check(plugin.getPollingStatus()?.state === "idle", "initial polling idle");
        const origStart = bot.start.bind(bot);
        let conflictStarts = 0;
        bot.start = async () => {
            conflictStarts++;
            const err = new Error("Conflict");
            err.error_code = 409;
            throw err;
        };
        plugin.bot.start();
        await settle();
        check(
            plugin.getPollingStatus()?.state === "conflict" && conflictStarts === 1,
            "409 conflict stops without retry",
        );
        bot.start = origStart;
        await plugin.initBot(false);
        const liveBot = plugin.bot.bot;
        liveBot.botInfo = { id: 2, is_bot: true, username: "probe_bot", first_name: "Bot" };
        let autoHintData;
        liveBot.api.config.use(async (_, method, payload) => {
            if (method === "sendMessage" && payload.protect_content)
                privateReplies.push(payload.text);
            if (method === "sendMessage") {
                keyboard = payload.reply_markup?.inline_keyboard;
                const d = keyboard?.flat().find((k) => k.callback_data.startsWith("co|chat|"));
                if (d) autoHintData = d.callback_data;
            }
            return { ok: true, result: { chat: { id: 1 }, message_id: privateReplies.length + 1 } };
        });
        const sendLive = (id, text, extra = {}) => {
            const msg = {
                message_id: id,
                date: Math.floor(Date.now() / 1000),
                from: { id, is_bot: false, first_name: "Test" },
                chat: { type: "private", id },
                text,
                ...extra,
            };
            if (msg.text === undefined) delete msg.text;
            return liveBot.handleUpdate({ update_id: id, message: msg });
        };
        await sendLive(1, undefined, {
            voice: { file_id: "v", file_unique_id: "vu", duration: 1 },
            caption: "voice-passthrough",
        });
        check(
            (notes.get("Probe.md") || "").includes("voice-passthrough"),
            "empty stt voice passthrough",
        );
        const autoLong = "a".repeat(105);
        await plugin.companion.chat.chatEnd();
        await plugin.companion.chat.chatStart("auto");
        await sendLive(1, autoLong);
        const afterAuto = notes.get("Probe.md");
        check(afterAuto.includes(autoLong) && !!autoHintData, "auto-chat long hint emitted");
        const prevPrompts = prompts.length;
        const cbUpdate = {
            update_id: 201,
            callback_query: {
                id: "auto-chat-cb",
                data: autoHintData,
                chat_instance: "probe",
                message: {
                    message_id: 99,
                    date: Math.floor(Date.now() / 1000),
                    from: liveBot.botInfo,
                    chat: { type: "private", id: 1 },
                },
                from: { id: 1, is_bot: false, first_name: "Test" },
            },
        };
        await liveBot.handleUpdate(cbUpdate);
        await liveBot.handleUpdate(cbUpdate);
        check(
            prompts.length === prevPrompts + 1 && notes.get("Probe.md") === afterAuto,
            "co|chat single-use without note edit",
        );
        await plugin.companion.chat.chatEnd();
        tab.containerEl = el;
        tab.display();
        await settle();
        const command = [...el.querySelectorAll(".tg-companion-rule-editor")].find(
            (row) => row.querySelector("input")?.value === words[0],
        );
        command.querySelector(".extra-setting-button").click();
        await settle();
        check(saved.custom_commands.length === 2 && !selectRecipe(1).disabled, "remove command");
        check(notes.get("Probe.md") === afterAuto, "queries and removal preserve notes");
        cfg.userId = "1";
        cfg.agentDeck = "agentDeck.json";
        tab.hide();
        el.empty();
        tab.display();
        await settle();
        check(!el.textContent.includes("Atlas agentDeck example"), "snapshot health hides excerpt");
        result.ok = true;
    } catch (e) {
        result.error = String(e.stack).slice(0, 450);
    } finally {
        tab?.hide();
        plugin?.unload();
        root.remove();
    }
    return "COMPANION_QA=" + JSON.stringify(result);
};
