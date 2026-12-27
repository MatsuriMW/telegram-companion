import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { SpeechTranscriber } from "../../src/voice/run-transcribe-command";
import { deferred } from "../support/companion-host";

function setupDesktop(t: import("node:test").TestContext) {
    const prev = globalThis.window;
    const spawned: {
        cmd: string;
        args: string[];
        child: EventEmitter & {
            stdout: EventEmitter;
            stderr: EventEmitter;
            stdin: { end: () => void };
            kill: () => void;
            killed: boolean;
        };
    }[] = [];
    const files = new Map<string, Uint8Array>();
    const unlinked: string[] = [];
    let spawnImpl: (cmd: string, args: string[]) => void = () => {};

    const fakeFs = {
        existsSync: (p: string) => files.has(p),
        writeFileSync: (p: string, data: Uint8Array) => {
            files.set(p, data);
        },
        unlinkSync: (p: string) => {
            unlinked.push(p);
            files.delete(p);
        },
    };
    const cp = {
        spawn: (cmd: string, args: string[]) => {
            const child = Object.assign(new EventEmitter(), {
                stdout: new EventEmitter(),
                stderr: new EventEmitter(),
                stdin: { end: () => {} },
                killed: false,
                kill() {
                    this.killed = true;
                },
            });
            spawned.push({ cmd, args, child });
            spawnImpl(cmd, args);
            return child;
        },
    };
    const win = {
        setTimeout,
        clearTimeout,
        require: (name: string) => {
            if (name === "child_process") return cp;
            if (name === "os") return { tmpdir: () => "/tmp", homedir: () => "/home/test" };
            if (name === "process") return { env: {}, platform: "darwin" };
            if (name === "path") return require("node:path");
            if (name === "fs") return fakeFs;
            throw new Error("Unexpected require: " + name);
        },
    };
    Object.assign(globalThis, { window: win });
    t.after(() => {
        Object.assign(globalThis, { window: prev });
    });
    return {
        spawned,
        files,
        unlinked,
        onSpawn: (fn: (cmd: string, args: string[]) => void) => {
            spawnImpl = fn;
        },
    };
}

test("SpeechTranscriber requires {in}, serializes jobs, and cleans temp files", async (t) => {
    const env = setupDesktop(t);
    const transcriber = new SpeechTranscriber();
    await assert.rejects(() => transcriber.transcribe("whisper-cli", "/tmp/a.ogg"), /\{in\}/);
    await assert.rejects(() => transcriber.transcribe("{in} -nt", "/tmp/a.ogg"), /\{in\}/);

    const first = deferred<void>();
    const p1 = transcriber.transcribeBytes("whisper-cli -f {in}", new Uint8Array([1, 2]), "oga");
    const p2 = transcriber.transcribeBytes("whisper-cli -f {in}", new Uint8Array([3, 4]), "oga");
    await new Promise((r) => setImmediate(r));
    assert.equal(env.spawned.length, 1);
    assert.equal(env.files.size, 1);

    const c1 = env.spawned[0].child;
    c1.stdout.emit("data", "  first transcript \n");
    c1.emit("close", 0);
    first.resolve();
    await first.promise;
    assert.equal(await p1, "first transcript");

    await new Promise((r) => setImmediate(r));
    assert.equal(env.spawned.length, 2);
    const c2 = env.spawned[1].child;
    c2.stdout.emit("data", "second transcript");
    c2.emit("close", 0);
    assert.equal(await p2, "second transcript");
    assert.equal(env.files.size, 0);
    assert.equal(env.unlinked.length, 2);
});

test("SpeechTranscriber times out cleanly and rejects empty output", async (t) => {
    const env = setupDesktop(t);
    const timers: { fn: () => void }[] = [];
    t.mock.method(window, "setTimeout", (fn: () => void) => {
        timers.push({ fn });
        return timers.length;
    });
    t.mock.method(window, "clearTimeout", () => {});

    const transcriber = new SpeechTranscriber();
    const timed = transcriber.transcribeBytes("whisper-cli -f {in}", new Uint8Array([1]), "ogg", 1);
    await new Promise((r) => setImmediate(r));
    timers[0].fn();
    await assert.rejects(() => timed, /timed out/i);
    assert.equal(env.spawned[0].child.killed, true);
    assert.equal(env.files.size, 0);

    const empty = transcriber.transcribeBytes(
        "whisper-cli -f {in}",
        new Uint8Array([2]),
        "ogg",
        10,
    );
    await new Promise((r) => setImmediate(r));
    env.spawned[1].child.emit("close", 0);
    await assert.rejects(() => empty, /no text/i);
});

test("SpeechTranscriber dispose kills active child and retries cleanup on delayed close", async (t) => {
    const env = setupDesktop(t);
    const transcriber = new SpeechTranscriber();
    const pending = transcriber.transcribeBytes("whisper-cli -f {in}", new Uint8Array([9]), "ogg");
    await new Promise((r) => setImmediate(r));
    const child = env.spawned[0].child;
    const tempPath = [...env.files.keys()][0];
    assert.ok(tempPath);

    transcriber.dispose();
    await assert.rejects(() => pending, /stopped/i);
    assert.equal(child.killed, true);

    // Simulate Windows holding the file handle until the process emits close.
    env.files.set(tempPath, new Uint8Array([9]));
    child.emit("close", null);
    assert.equal(env.files.has(tempPath), false);
});
