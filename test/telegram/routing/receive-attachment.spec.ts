import { test } from "node:test";
import assert from "node:assert/strict";
import { companionHost } from "../../support/companion-host";

function photoFile(h: ReturnType<typeof companionHost>) {
    h.bot.api.config.use(async (prev, method, payload, signal) => {
        if (method === "getFile")
            return { ok: true, result: { file_path: "photos/file.jpg" } } as never;
        return prev(method, payload, signal);
    });
}

test("download failure never echoes the authenticated file URL in replies or logs", async (t) => {
    const token = "fixture-only";
    const h = companionHost(t, { token, download_media: true });
    photoFile(h);
    const request = t.mock.method(require("obsidian"), "requestUrl", async (url: string) => {
        throw Error(url);
    });
    const output: string[] = [];
    for (const method of ["debug", "log", "error", "warn"] as const)
        t.mock.method(console, method, (...parts: unknown[]) => output.push(parts.join(" ")));
    await h.receive("", {
        text: undefined,
        photo: [{ file_id: "photo", file_unique_id: "id", width: 1, height: 1 }],
        caption: "saved",
    });
    assert.equal(request.mock.callCount(), 1);
    const replies = h.calls
        .filter((c) => c.method === "sendMessage")
        .map((c) => String(c.payload.text));
    assert.match(replies.join(" "), /Failed to download/);
    assert.doesNotMatch([...replies, ...output].join(" "), /fixture-only|api\.telegram\.org/);
});

test("failed downloads save the caption but never delete the original or claim success", async (t) => {
    const h = companionHost(t, { download_media: true, action_after_reception: "delete" });
    photoFile(h);
    t.mock.method(require("obsidian"), "requestUrl", async () => {
        h.plugin.settings.download_media = false;
        return {};
    });
    await h.receive("", {
        text: undefined,
        photo: [{ file_id: "photo", file_unique_id: "photo", width: 1, height: 1 }],
        caption: "keep",
    });
    assert.equal(h.plugin.settings.download_media, false);
    assert.ok([...h.notes.values()].includes("keep"));
    assert.ok(!h.calls.some((c) => ["deleteMessage", "setMessageReaction"].includes(c.method)));
});

test("a photo is stored in a new directory before the note and delete receipt", async (t) => {
    const h = companionHost(t, {
        download_media: true,
        download_dir: "Media/Photos",
        image_scale: 100,
        action_after_reception: "delete",
    });
    const bytes = new Uint8Array([1, 2, 3]).buffer;
    photoFile(h);
    t.mock.method(require("obsidian"), "requestUrl", async () => ({ arrayBuffer: bytes }));
    const vault = h.plugin.app.vault;
    const saved: string[] = [];
    Object.assign(vault, {
        adapter: { exists: async () => false },
        createBinary: async (path: string, data: ArrayBuffer) => {
            assert.ok(vault.getAbstractFileByPath("Media/Photos"));
            assert.deepEqual(data, bytes);
            assert.equal(h.writes.length, 0);
            assert.ok(!h.calls.some((c) => c.method === "deleteMessage"));
            saved.push(path);
        },
    });
    await h.receive("", {
        text: undefined,
        photo: [{ file_id: "photo", file_unique_id: "photo", width: 1, height: 1 }],
        caption: "album",
    });
    assert.equal(saved.length, 1);
    assert.match(saved[0], /^Media\/Photos\/\d{8}-1\.jpg$/);
    assert.ok(
        [...h.notes.values()].some(
            (text) =>
                text.includes("![[" + saved[0].split("/").pop() + "]]") && text.includes("album"),
        ),
    );
    assert.ok(h.calls.some((c) => c.method === "deleteMessage"));
});

test("duplicate attachment filenames are suffixed with -2 and embedded with the actual saved name", async (t) => {
    const h = companionHost(t, { download_media: true, download_dir: "Media/Photos" });
    const bytes = new Uint8Array([1, 2, 3]).buffer;
    photoFile(h);
    t.mock.method(require("obsidian"), "requestUrl", async () => ({ arrayBuffer: bytes }));
    const vault = h.plugin.app.vault;
    const saved: string[] = [];
    const existing = new Set<string>();
    Object.assign(vault, {
        adapter: { exists: async (path: string) => existing.has(path) },
        createBinary: async (path: string) => {
            existing.add(path);
            saved.push(path);
        },
    });
    const fields = {
        text: undefined,
        message_id: 77,
        photo: [{ file_id: "photo", file_unique_id: "photo", width: 1, height: 1 }],
        caption: "dup",
    };
    await h.receive("", fields);
    await h.receive("", fields);
    assert.equal(saved.length, 2);
    assert.match(saved[0], /^Media\/Photos\/\d{8}-77\.jpg$/);
    assert.match(saved[1], /^Media\/Photos\/\d{8}-77-2\.jpg$/);
    const secondName = saved[1].split("/").pop()!;
    assert.ok([...h.notes.values()].some((text) => text.includes(`![[${secondName}]]`)));
});

test("attachments over Telegram 20MB limit report a clear limit message without calling getFile", async (t) => {
    const h = companionHost(t, { download_media: true });
    let getFileCalls = 0;
    h.bot.api.config.use(async (prev, method, payload, signal) => {
        if (method === "getFile") getFileCalls++;
        return prev(method, payload, signal);
    });
    await h.receive("", {
        text: undefined,
        video: {
            file_id: "vid",
            file_unique_id: "vid",
            width: 1,
            height: 1,
            duration: 10,
            file_size: 21 * 1024 * 1024,
        },
        caption: "large",
    });
    assert.equal(getFileCalls, 0);
    const replies = h.calls
        .filter((c) => c.method === "sendMessage")
        .map((c) => String(c.payload.text));
    assert.match(replies.join(" "), /20MB/);
});
