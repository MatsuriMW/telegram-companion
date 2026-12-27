async function verifyDesktop(dir) {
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
        const vault = {
            adapter: { exists: async () => false },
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
            workspace: { onLayoutReady() {} },
            vault,
        };
        const host = {
            app: qa,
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
        let saved = { allow_users: ["1"], is_custom_file: true, custom_file_path: "Probe.md" };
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
            await plugin.saveSettings();
            check(
                plugin.companion.cfg.backend === value && !selector.isConnected,
                "backend redraw",
            );
        }
        tab.hide();
        plugin.unload();
        await load();
        check(plugin.settings.daily_note_time_cutoff === "04:30", "reload");
        Object.assign(plugin.settings, { disable_auto_reception: true, token: "synthetic" });
        await plugin.initBot();
        const bot = plugin.bot.bot;
        bot.botInfo = { id: 2, is_bot: true, username: "probe_bot", first_name: "Bot" };
        bot.api.config.use(async () => ({ ok: true, result: true }));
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
        await send(9, "ignored");
        await send(1, "recorded");
        await send(1, "/chat");
        check(plugin.companion.chat.chatActive() === "explicit", "chat");
        check(notes.get("Probe.md") === "recorded", "record");
        result.ok = true;
    } catch (e) {
        result.error = String(e.stack).slice(0, 450);
    } finally {
        tab?.hide();
        plugin?.unload();
        root.remove();
    }
    return "COMPANION_QA=" + JSON.stringify(result);
}
