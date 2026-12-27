import { tr } from "../localization/select-interface-language";
import {
    spawnDesktopCommand,
    nodeRequire,
    type NodeOs,
    type NodePath,
} from "../platform/desktop-process-environment";
import { Platform } from "obsidian";

// 语音回复：把陪聊回复交给设置里的配音命令念成语音（Telegram 语音消息要 OGG Opus）。
// 命令是用户自己的本机工具，插件只负责传字、取文件；文字从标准输入给，命令里写 {text} 就改成当参数给。

/** 按空白拆成参数，引号里的空白不拆。不经过 shell。 */
export function splitCommand(cmd: string): string[] {
    const out: string[] = [];
    let cur = "";
    let quote: string | null = null;
    let quoted = false;
    for (const ch of cmd.trim()) {
        if (quote) {
            if (ch === quote) quote = null;
            else cur += ch;
        } else if (ch === '"' || ch === "'") {
            quote = ch;
            quoted = true;
        } else if (/\s/.test(ch)) {
            if (cur || quoted) out.push(cur);
            cur = "";
            quoted = false;
        } else cur += ch;
    }
    if (cur || quoted) out.push(cur);
    return out;
}

export class SpeechQueue {
    private queue: Promise<unknown> = Promise.resolve();
    private abortActive: (() => void) | null = null;
    private disposed = false;

    /** Serialize speech synthesis inside this plugin instance. */
    synthesize(command: string, text: string, timeoutSec = 300): Promise<Uint8Array> {
        if (this.disposed)
            return Promise.reject(
                new Error(tr("语音回复已停止", "Voice synthesis has been stopped")),
            );
        const run = this.queue.then(() => {
            if (this.disposed)
                throw new Error(tr("语音回复已停止", "Voice synthesis has been stopped"));
            return runCommand(command, text, timeoutSec, (onAbort) => {
                this.abortActive = onAbort;
            });
        });
        this.queue = run.catch(() => {});
        return run;
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        const abort = this.abortActive;
        this.abortActive = null;
        abort?.();
    }
}

/** 用配音命令把 text 念成语音，返回音频文件的内容。 */
export function synthesize(command: string, text: string, timeoutSec = 300): Promise<Uint8Array> {
    return runCommand(command, text, timeoutSec);
}

function runCommand(
    command: string,
    text: string,
    timeoutSec: number,
    track?: (onAbort: () => void) => void,
): Promise<Uint8Array> {
    if (!Platform.isDesktopApp)
        return Promise.reject(
            new Error(tr("语音回复只能在桌面端用", "Voice replies only work on desktop")),
        );
    const argv = splitCommand(command);
    if (!argv.length) return Promise.reject(new Error(tr("没填配音命令", "No voice command set")));
    if (!argv.some((a) => a.includes("{out}")))
        return Promise.reject(
            new Error(
                tr(
                    "配音命令里要写 {out}（输出文件）",
                    "The voice command needs {out} (the output file)",
                ),
            ),
        );
    const os = nodeRequire<NodeOs>("os");
    const path = nodeRequire<NodePath>("path");
    const fs = nodeRequire<{
        readFileSync(p: string): Uint8Array;
        existsSync(p: string): boolean;
        unlinkSync(p: string): void;
    }>("fs");
    const out = path.join(os.tmpdir(), `telegram-companion-voice-${crypto.randomUUID()}.ogg`);
    const asArg = argv.some((a) => a.includes("{text}"));
    const args = argv.slice(1).map((a) => a.split("{out}").join(out).split("{text}").join(text));
    const cleanup = () => {
        try {
            if (fs.existsSync(out)) fs.unlinkSync(out);
        } catch {
            /* 临时文件删不掉也不要紧 */
        }
    };
    return new Promise((resolve, reject) => {
        const child = spawnDesktopCommand(argv[0], args);
        let settled = false;
        let err = "";
        const finish = (cb: () => void) => {
            if (settled) return;
            settled = true;
            window.clearTimeout(timer);
            track?.(() => {});
            cb();
        };
        const timer = window.setTimeout(() => {
            finish(() => {
                child.kill();
                cleanup();
                reject(new Error(tr("配音超时", "The voice command timed out")));
            });
        }, timeoutSec * 1000);
        track?.(() => {
            finish(() => {
                child.kill();
                cleanup();
                reject(new Error(tr("语音回复已停止", "Voice synthesis has been stopped")));
            });
        });
        child.stderr?.on("data", (d) => (err += d.toString()));
        child.on("error", (e: Error) => {
            finish(() => {
                cleanup();
                reject(e);
            });
        });
        child.on("close", (code: number | null) => {
            if (settled) {
                cleanup();
                return;
            }
            finish(() => {
                if (code !== 0 || !fs.existsSync(out)) {
                    cleanup();
                    const why = err.trim().split(/\r?\n/).slice(-3).join(" ").slice(0, 300);
                    return reject(
                        new Error(
                            why ||
                                tr(
                                    `配音命令退出码 ${code}`,
                                    `The voice command exited with code ${code}`,
                                ),
                        ),
                    );
                }
                try {
                    resolve(new Uint8Array(fs.readFileSync(out)));
                } catch (error) {
                    reject(error instanceof Error ? error : new Error(String(error)));
                } finally {
                    cleanup();
                }
            });
        });
        if (!asArg) child.stdin?.write(text);
        child.stdin?.end();
    });
}
