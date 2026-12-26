import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { it, describe } from "node:test";
import { callModel } from "../../src/models/model-backends";
import { COMPANION_DEFAULTS } from "../../src/settings/companion-settings";
import { synthesize } from "../../src/voice/run-speech-command";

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
    it("passes windowsHide: true from synthesize() and callModel(cli)", async () => {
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
                    { ...COMPANION_DEFAULTS, backend: "cli", cliPath: "fake-claude" },
                    "hi",
                );
                assert.equal(reply, "ok");
            },
        );
        assert.equal(calls.length, 2);
        assert.equal(calls[0].opts.windowsHide, true);
        assert.equal(calls[1].opts.windowsHide, true);
    });

    it("enforces windowsHide: true on every child_process spawn/exec/execFile call in src/", () => {
        const srcRoot = path.resolve(process.cwd(), "src");
        const files: string[] = [];
        const walk = (dir: string) => {
            for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
                const abs = path.join(dir, ent.name);
                if (ent.isDirectory()) walk(abs);
                else if (ent.name.endsWith(".ts")) files.push(abs);
            }
        };
        walk(srcRoot);

        const nodeTs = fs.readFileSync(
            path.join(srcRoot, "platform", "desktop-process-environment.ts"),
            "utf8",
        );
        assert.match(nodeTs, /windowsHide:\s*true/);

        let spawnSites = 0;
        for (const abs of files) {
            const code = fs.readFileSync(abs, "utf8");
            if (!code.includes("child_process")) continue;
            for (const m of code.matchAll(/\b(?:spawn|exec|execFile)(?:Sync)?\s*\(/g)) {
                spawnSites += 1;
                const snippet = code.slice(m.index, m.index + 220);
                assert.match(
                    snippet,
                    /windowsHide:\s*true/,
                    `${path.relative(process.cwd(), abs)} missing windowsHide: true near: ${snippet}`,
                );
            }
        }
        assert.ok(spawnSites >= 2, `expected at least 2 child_process calls, found ${spawnSites}`);
    });
});
