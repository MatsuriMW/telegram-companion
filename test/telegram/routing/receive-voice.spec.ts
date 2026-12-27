import assert from "node:assert/strict";
import { test } from "node:test";
import { moment } from "obsidian";
import { companionHost } from "../../support/companion-host";

const today = () => moment().format("[Daily/]YYYY-MM-DD[.md]");

function voiceFile(h: ReturnType<typeof companionHost>) {
    h.bot.api.config.use(async (prev, method, payload, signal) => {
        if (method === "getFile") {
            return { ok: true, result: { file_path: "voice/note.oga" } } as never;
        }
        return prev(method, payload, signal);
    });
}

test("empty stt_command keeps voice messages on the attachment path", async (t) => {
    const h = companionHost(t, { stt_command: "", download_media: false });
    const spy = t.mock.method(h.co.transcriber, "transcribeBytes", async () => "should-not-run");
    await h.receive("", {
        text: undefined,
        voice: { file_id: "v1", file_unique_id: "vu1", duration: 3 },
        caption: "voice memo",
    });
    assert.equal(spy.mock.callCount(), 0);
    assert.equal(h.notes.get(today()), "voice memo");
});

test("record mode saves one combined entry with transcript and audio embed", async (t) => {
    const h = companionHost(t, {
        stt_command: "whisper -f {in}",
        download_media: true,
        download_dir: "Media",
    });
    voiceFile(h);
    const bytes = new Uint8Array([1, 2, 3]).buffer;
    t.mock.method(require("obsidian"), "requestUrl", async () => ({ arrayBuffer: bytes }));
    t.mock.method(h.co.transcriber, "transcribeBytes", async () => "remember to buy milk");
    const saved: string[] = [];
    Object.assign(h.plugin.app.vault, {
        adapter: { exists: async () => false },
        createBinary: async (path: string) => {
            saved.push(path);
        },
    });
    await h.receive("", {
        text: undefined,
        message_id: 55,
        voice: { file_id: "v2", file_unique_id: "vu2", duration: 4 },
    });
    assert.equal(saved.length, 1);
    assert.equal(h.writes.length, 1);
    const note = h.notes.get(today())!;
    assert.match(note, /remember to buy milk/);
    assert.ok(note.includes(`![[${saved[0].split("/").pop()!}]]`));
});

test("transcription failure in record mode preserves the saved audio with a sanitized hint", async (t) => {
    const h = companionHost(t, {
        stt_command: "whisper -f {in}",
        download_media: true,
        download_dir: "Media",
    });
    voiceFile(h);
    t.mock.method(console, "warn", () => {});
    t.mock.method(require("obsidian"), "requestUrl", async () => ({
        arrayBuffer: new Uint8Array([1, 2]).buffer,
    }));
    t.mock.method(h.co.transcriber, "transcribeBytes", async () => {
        throw new Error("secret-stderr-line");
    });
    Object.assign(h.plugin.app.vault, {
        adapter: { exists: async () => false },
        createBinary: async () => {},
    });
    await h.receive("", {
        text: undefined,
        message_id: 56,
        voice: { file_id: "v3", file_unique_id: "vu3", duration: 4 },
    });
    const replies = h.calls
        .filter((c) => c.method === "sendMessage")
        .map((c) => String(c.payload.text));
    assert.match(replies.join(" "), /transcription failed/i);
    assert.doesNotMatch(replies.join(" "), /secret-stderr-line/);
    assert.equal(h.writes.length, 1);
});

test("voice mode routes transcribed voice into bidirectional voice reply", async (t) => {
    const h = companionHost(t, { stt_command: "whisper -f {in}" });
    voiceFile(h);
    t.mock.method(require("obsidian"), "requestUrl", async () => ({
        arrayBuffer: new Uint8Array([7, 8]).buffer,
    }));
    t.mock.method(h.co.transcriber, "transcribeBytes", async () => "how is my week going");
    const speak = t.mock.method(h.co.voice, "speak", async () => null);
    h.co.llmFull = async (prompt) => {
        h.prompts.push(prompt);
        return { text: "going well", backend: "cli" };
    };
    const chat = await h.co.chat.chatStart("explicit");
    chat.voice = true;
    await h.receive("", {
        text: undefined,
        voice: { file_id: "v4", file_unique_id: "vu4", duration: 2 },
    });
    assert.equal(h.prompts.length, 1);
    assert.ok(h.prompts[0].includes("how is my week going"));
    assert.equal(speak.mock.callCount(), 1);
    assert.equal(h.writes.length, 0);
});

test("transcribed private reserved command never dispatches private tools", async (t) => {
    const h = companionHost(t, { stt_command: "whisper -f {in}" });
    Object.assign(h.plugin.settings.privateTools, { userId: "1", journal: true });
    voiceFile(h);
    t.mock.method(require("obsidian"), "requestUrl", async () => ({
        arrayBuffer: new Uint8Array([1]).buffer,
    }));
    t.mock.method(h.co.transcriber, "transcribeBytes", async () => "/recall SecretProject");
    const runSpy = t.mock.method(h.telegram.queries, "run", async () => {});
    await h.receive("", {
        text: undefined,
        voice: { file_id: "v5", file_unique_id: "vu5", duration: 2 },
    });
    assert.equal(runSpy.mock.callCount(), 0);
    assert.equal(h.notes.get(today()), "/recall SecretProject");
});

test("chat mode STT failure reuses downloaded bytes instead of fetching twice", async (t) => {
    const h = companionHost(t, { stt_command: "whisper -f {in}", download_media: true });
    let getFileCalls = 0;
    h.bot.api.config.use(async (prev, method, payload, signal) => {
        if (method === "getFile") {
            getFileCalls++;
            return { ok: true, result: { file_path: "voice/note.oga" } } as never;
        }
        return prev(method, payload, signal);
    });
    t.mock.method(console, "warn", () => {});
    const reqSpy = t.mock.method(require("obsidian"), "requestUrl", async () => ({
        arrayBuffer: new Uint8Array([1, 2]).buffer,
    }));
    const sttSpy = t.mock.method(h.co.transcriber, "transcribeBytes", async () => {
        throw new Error("boom");
    });
    Object.assign(h.plugin.app.vault, {
        adapter: { exists: async () => false },
        createBinary: async () => {},
    });
    await h.co.chat.chatStart("explicit");
    await h.receive("", {
        text: undefined,
        voice: { file_id: "v6", file_unique_id: "vu6", duration: 2 },
    });
    assert.equal(getFileCalls, 1);
    assert.equal(reqSpy.mock.callCount(), 1);
    assert.equal(sttSpy.mock.callCount(), 1);
    assert.equal(h.writes.length, 1);
});

test("download failure with download_media off still sends a sanitized notice", async (t) => {
    const h = companionHost(t, { stt_command: "whisper -f {in}", download_media: false });
    h.bot.api.config.use(async (prev, method, payload, signal) => {
        if (method === "getFile") throw new Error("network down");
        return prev(method, payload, signal);
    });
    await h.receive("", {
        text: undefined,
        voice: { file_id: "v7", file_unique_id: "vu7", duration: 2 },
    });
    const replies = h.calls
        .filter((c) => c.method === "sendMessage")
        .map((c) => String(c.payload.text));
    assert.match(replies.join(" "), /Failed to download voice message/i);
});
