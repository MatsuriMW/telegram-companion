import assert from "node:assert/strict";
import path from "node:path";
import { it, describe } from "node:test";
import { callModel } from "../../src/models/model-backends";
import { defaultCompanionSettings } from "../../src/settings/companion-settings";
import { synthesize } from "../../src/voice/run-speech-command";
import { SpeechTranscriber } from "../../src/voice/run-transcribe-command";

function makeFakeChild(stdoutChunk = "", closeCode = 0) {
    const handlers: Record<string, ((...args: unknown[]) => void)[]> = {};
    const on = (event: string, cb: (...args: unknown[]) => void) => {
        (handlers[event] ||= []).push(cb);
    };
    const emit = (event: string, ...args: unknown[]) => {
        for (const cb of handlers[event] || []) cb(...args);
    };
    return {
        stdout: {
            on: (event: string, cb: (chunk: { toString(): string }) => void) => {
                if (event === "data" && stdoutChunk) {
                    queueMicrotask(() => cb({ toString: () => stdoutChunk }));
                }
            },
        },
        stderr: { on: () => {} },
        stdin: {
            write: () => {},
            end: () => {
                queueMicrotask(() => emit("close", closeCode));
            },
        },
        on,
        kill: () => {},
    };
}

function withStubbedWindowRequire(
    req: (id: string) => unknown,
    fn: () => Promise<void>,
): Promise<void> {
    const g = globalThis as unknown as { window?: unknown };
    const prev = g.window;
    g.window = {
        require: req,
        setTimeout: globalThis.setTimeout.bind(globalThis),
        clearTimeout: globalThis.clearTimeout.bind(globalThis),
    };
    return fn().finally(() => {
        if (prev === undefined) delete g.window;
        else g.window = prev;
    });
}

describe("Windows spawn hardening", () => {
    it("passes windowsHide: true and never uses shell from synthesize(), callModel(cli) and SpeechTranscriber", async () => {
        const calls: { bin: string; opts: Record<string, unknown> }[] = [];
        await withStubbedWindowRequire(
            (id) => {
                if (id === "os") return { homedir: () => "/Users/alice", tmpdir: () => "/tmp" };
                if (id === "path") return path;
                if (id === "process") return { platform: "darwin", env: { PATH: "/usr/bin" } };
                if (id === "fs") {
                    return {
                        existsSync: () => true,
                        readFileSync: () => new Uint8Array([1, 2, 3]),
                        unlinkSync: () => {},
                    };
                }
                if (id === "child_process") {
                    return {
                        spawn: (bin: string, _args: string[], opts: Record<string, unknown>) => {
                            calls.push({ bin, opts });
                            const out =
                                bin === "fake-claude"
                                    ? JSON.stringify({ is_error: false, result: "ok" })
                                    : bin === "fake-stt"
                                      ? "transcribed"
                                      : "";
                            return makeFakeChild(out, 0);
                        },
                    };
                }
                throw new Error(`unexpected require(${id})`);
            },
            async () => {
                const audio = await synthesize("fake-tts --out {out}", "hello");
                assert.deepEqual(audio, new Uint8Array([1, 2, 3]));
                const reply = await callModel(
                    { ...defaultCompanionSettings(), backend: "cli", cliPath: "fake-claude" },
                    "hi",
                );
                assert.equal(reply, "ok");
                const text = await new SpeechTranscriber().transcribe(
                    "fake-stt -f {in}",
                    "/tmp/in.ogg",
                );
                assert.equal(text, "transcribed");
            },
        );
        assert.equal(calls.length, 3);
        for (const call of calls) {
            assert.equal(call.opts.windowsHide, true);
            assert.equal(Boolean(call.opts.shell), false);
        }
    });
});
