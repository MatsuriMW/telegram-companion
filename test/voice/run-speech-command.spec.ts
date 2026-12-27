import assert from "node:assert/strict";
import path from "node:path";
import { it, describe } from "node:test";
import { splitCommand, SpeechQueue } from "../../src/voice/run-speech-command";

describe("splitCommand", () => {
    it("splits on whitespace", () => {
        assert.deepEqual(splitCommand("  tts  -o {out} - "), ["tts", "-o", "{out}", "-"]);
    });

    it("keeps quoted parts together, including empty ones", () => {
        assert.deepEqual(splitCommand(`say --voice "温柔 女声" '' {text}`), [
            "say",
            "--voice",
            "温柔 女声",
            "",
            "{text}",
        ]);
    });
});

describe("SpeechQueue", () => {
    it("serializes inside one instance, isolates across instances, and kills active work on dispose", async () => {
        const events: string[] = [];
        const killed: string[] = [];
        const unlinked: string[] = [];
        const children: {
            args: string[];
            close(code: number): void;
        }[] = [];
        const g = globalThis as unknown as { window?: unknown };
        const prev = g.window;
        g.window = {
            setTimeout: globalThis.setTimeout.bind(globalThis),
            clearTimeout: globalThis.clearTimeout.bind(globalThis),
            require: (id: string) => {
                if (id === "os") return { homedir: () => "/tmp", tmpdir: () => "/tmp" };
                if (id === "path") return path;
                if (id === "process") return { platform: "darwin", env: { PATH: "/usr/bin" } };
                if (id === "fs") {
                    return {
                        existsSync: () => true,
                        readFileSync: () => new Uint8Array([1]),
                        unlinkSync: (p: string) => unlinked.push(p),
                    };
                }
                if (id === "child_process") {
                    return {
                        spawn: (_bin: string, args: string[]) => {
                            const label = args[args.length - 1];
                            events.push("spawn:" + label);
                            const handlers: Record<string, ((...a: unknown[]) => void)[]> = {};
                            const child = {
                                args,
                                stderr: { on: () => {} },
                                stdin: { write: () => {}, end: () => {} },
                                on: (ev: string, cb: (...a: unknown[]) => void) => {
                                    (handlers[ev] ||= []).push(cb);
                                },
                                kill: () => {
                                    killed.push(label);
                                },
                                close: (code: number) => {
                                    for (const cb of handlers.close ?? []) cb(code);
                                },
                            };
                            children.push(child);
                            return child;
                        },
                    };
                }
                throw new Error(`unexpected require(${id})`);
            },
        };
        try {
            const first = new SpeechQueue();
            const second = new SpeechQueue();
            const a = first.synthesize("tts --out {out} A", "hello");
            const b = first.synthesize("tts --out {out} B", "world");
            const c = second.synthesize("tts --out {out} C", "other");
            await new Promise((r) => setTimeout(r, 10));
            assert.deepEqual(events, ["spawn:A", "spawn:C"]);
            first.dispose();
            await assert.rejects(a, /stopped|已停止/);
            await assert.rejects(b, /stopped|已停止/);
            assert.deepEqual(killed, ["A"]);
            assert.equal(unlinked.length, 1);
            children[0].close(1);
            assert.equal(unlinked.length, 2);
            children[1].close(0);
            assert.deepEqual(await c, new Uint8Array([1]));
        } finally {
            if (prev === undefined) delete g.window;
            else g.window = prev;
        }
    });
});
