import TelegramCompanionPlugin from "../../src/plugin/telegram-companion-plugin";
import { TelegramBot } from "../../src/telegram/start-bot-listener";
import { CompanionRuntime } from "../../src/plugin/companion-runtime";
import { type PluginSettings, defaultPluginSettings } from "../../src/settings/plugin-settings";
import { type App, moment, TFolder, TFile } from "obsidian";
import type { UserFromGetMe, Message, Update } from "grammy/types";
import type { TestContext } from "node:test";

export const profileAnswer = "<<<近况>>>\n- 💼 progress\n<<<建议>>>\n";
export function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((r) => {
        resolve = r;
    });
    return { promise, resolve };
}

export function companionHost(t: TestContext, overrides: Partial<PluginSettings> = {}) {
    const files = new Map<string, TFile>();
    const notes = new Map<string, string>();
    const folders = new Map<string, TFolder>();
    const folder = (path: string) => {
        const dir = Object.assign(new TFolder(), { path, children: [] as TFile[] });
        folders.set(path, dir);
        return dir;
    };
    folder("/");
    folder("Daily");
    function put(path: string, text: string) {
        let file = files.get(path);
        if (!file) {
            const base = path.split("/").pop()!.replace(/\.md$/, "");
            file = Object.assign(new TFile(), { path, basename: base, extension: "md" });
            files.set(path, file);
            folders.get(path.slice(0, path.lastIndexOf("/")) || "/")?.children.push(file);
        }
        notes.set(path, text);
        return file;
    }
    const writes: string[] = [];
    const read = async (f: TFile) => notes.get(f.path) ?? "";
    let tail = Promise.resolve();
    const vault = {
        getAbstractFileByPath: (path: string) => files.get(path) ?? folders.get(path) ?? null,
        getFileByPath: (path: string) => files.get(path) ?? null,
        createFolder: async (path: string) => folder(path),
        create: async (path: string, text: string) => {
            if (files.has(path)) throw Error("duplicate note");
            return put(path, text);
        },
        cachedRead: read,
        read,
        process(f: TFile, fn: (s: string) => string) {
            const next = tail.then(() => {
                const text = fn(notes.get(f.path) ?? "");
                notes.set(f.path, text);
                writes.push(f.path);
                return text;
            });
            tail = next.then(
                () => {},
                () => {},
            );
            return next;
        },
    };
    const plugins: Record<string, unknown> = {};
    const daily = {
        enabled: true,
        instance: { options: { folder: "Daily", format: "YYYY-MM-DD", template: "" } },
    };
    const app = {
        vault,
        plugins: { plugins, getPlugin: (name: string) => plugins[name] },
        internalPlugins: { plugins: { "daily-notes": daily }, getPluginById: () => daily },
        foldManager: { save() {}, load() {} },
        metadataCache: { getFirstLinkpathDest: (path: string) => files.get(path) },
    };
    const prev = globalThis.window;
    Object.assign(globalThis, {
        window: { app, moment, setInterval, clearInterval, setTimeout, clearTimeout },
    });
    t.after(() => {
        Object.assign(globalThis, { window: prev });
    });
    const plugin = new TelegramCompanionPlugin(
        app as unknown as App,
        {} as TelegramCompanionPlugin["manifest"],
    );
    plugin.app = app as unknown as App;
    plugin.settings = structuredClone({
        ...defaultPluginSettings(),
        token: "test",
        allow_users: ["1"],
        owner_chat_id: 1,
        ...overrides,
    });
    let saved = structuredClone(plugin.settings);
    let savedState = structuredClone(plugin.runtimeState);
    plugin.saveData = async (data) => {
        saved = structuredClone(data);
    };
    plugin.loadData = async () => structuredClone(saved);
    plugin.saveRuntimeStateData = async (data) => {
        savedState = structuredClone(data);
    };
    plugin.loadRuntimeStateData = async () => structuredClone(savedState);
    const co = (plugin.companion = new CompanionRuntime(plugin));
    const prompts: string[] = [];
    co.llmFull = async (prompt) => {
        prompts.push(prompt);
        return { text: profileAnswer, backend: "cli" };
    };
    put(co.cfg.profilePath, "- About\n");
    const telegram = (plugin.bot = new TelegramBot({
        app: plugin.app,
        settings: plugin.settings,
        companion: co,
        pairing: plugin.pairing,
        saveSettings: () => plugin.saveSettings(),
    }));
    const bot = telegram.bot;
    bot.botInfo = { id: 2, is_bot: true, first_name: "Bot", username: "test_bot" } as UserFromGetMe;
    const calls: { method: string; payload: Record<string, unknown> }[] = [];
    const updates: Update[] = [];
    bot.api.config.use(async (_prev, method, payload) => {
        calls.push({ method, payload: { ...payload } });
        const result =
            method === "getUpdates"
                ? updates.splice(0)
                : { chat: { id: 1 }, message_id: calls.length };
        return { ok: true, result } as never;
    });
    let seq = 0;
    function update(text: string, fields: Partial<Message> = {}, id = 1): Update {
        const msg = {
            chat: { type: "private", id, first_name: "Owner" },
            from: { id, is_bot: false, first_name: "Owner" },
            message_id: ++seq,
            date: moment().unix(),
            text,
            ...fields,
        };
        if (msg.text === undefined) Reflect.deleteProperty(msg, "text");
        return { update_id: seq, message: msg } as Update;
    }
    const receive = (...args: Parameters<typeof update>) => bot.handleUpdate(update(...args));
    return {
        co,
        plugin,
        bot,
        telegram,
        daily,
        plugins,
        put,
        notes,
        writes,
        calls,
        prompts,
        updates,
        update,
        receive,
        saved: () => saved,
        savedState: () => savedState,
    };
}
