import { Platform } from "obsidian";
import { tr } from "../localization/select-interface-language";
import {
    nodeRequire,
    spawnDesktopCommand,
    type NodeOs,
    type NodePath,
} from "../platform/desktop-process-environment";
import { splitCommand } from "./run-speech-command";

interface FsLike {
    existsSync(p: string): boolean;
    writeFileSync(p: string, data: Uint8Array): void;
    unlinkSync(p: string): void;
}

/**
 * Instance-scoped serial speech-to-text command runner. Commands must include
 * `{in}` and are spawned directly without a shell.
 */
export class SpeechTranscriber {
    private queue: Promise<unknown> = Promise.resolve();
    private abortActive: (() => void) | null = null;
    private disposed = false;

    transcribe(command: string, inputPath: string, timeoutSec = 120): Promise<string> {
        return this.enqueue(() =>
            runTranscribeCommand(command, inputPath, timeoutSec, undefined, (onAbort) => {
                this.abortActive = onAbort;
            }),
        );
    }

    transcribeBytes(
        command: string,
        bytes: Uint8Array,
        ext = "ogg",
        timeoutSec = 120,
    ): Promise<string> {
        return this.enqueue(() => {
            if (!Platform.isDesktopApp) {
                throw new Error(
                    tr("语音转写只能在桌面端用", "Voice transcription only works on desktop"),
                );
            }
            const os = nodeRequire<NodeOs>("os");
            const path = nodeRequire<NodePath>("path");
            const fs = nodeRequire<FsLike>("fs");
            const safeExt = /^[a-z0-9]{1,8}$/i.test(ext) ? ext.toLowerCase() : "ogg";
            const inputPath = path.join(
                os.tmpdir(),
                `telegram-companion-stt-${crypto.randomUUID()}.${safeExt}`,
            );
            fs.writeFileSync(inputPath, bytes);
            const cleanup = () => {
                try {
                    if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath);
                } catch {
                    /* ignore Windows delayed handle release errors */
                }
            };
            return runTranscribeCommand(command, inputPath, timeoutSec, cleanup, (onAbort) => {
                this.abortActive = onAbort;
            });
        });
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        const abort = this.abortActive;
        this.abortActive = null;
        abort?.();
    }

    private enqueue<T>(task: () => Promise<T>): Promise<T> {
        if (this.disposed) {
            return Promise.reject(
                new Error(tr("语音转写已停止", "Voice transcription has been stopped")),
            );
        }
        const run = this.queue.then(() => {
            if (this.disposed) {
                throw new Error(tr("语音转写已停止", "Voice transcription has been stopped"));
            }
            return task();
        });
        this.queue = run.catch(() => {});
        return run;
    }
}

function runTranscribeCommand(
    command: string,
    inputPath: string,
    timeoutSec: number,
    cleanup?: () => void,
    track?: (onAbort: () => void) => void,
): Promise<string> {
    if (!Platform.isDesktopApp) {
        cleanup?.();
        return Promise.reject(
            new Error(tr("语音转写只能在桌面端用", "Voice transcription only works on desktop")),
        );
    }
    const argv = splitCommand(command);
    if (!argv.length) {
        cleanup?.();
        return Promise.reject(new Error(tr("没填语音转写命令", "No speech-to-text command set")));
    }
    if (!argv.slice(1).some((a) => a.includes("{in}"))) {
        cleanup?.();
        return Promise.reject(
            new Error(
                tr(
                    "语音转写命令里要写 {in}（输入音频文件）",
                    "The speech-to-text command needs {in} (the input audio file)",
                ),
            ),
        );
    }
    const args = argv.slice(1).map((a) => a.split("{in}").join(inputPath));
    return new Promise((resolve, reject) => {
        const child = spawnDesktopCommand(argv[0], args);
        let settled = false;
        let out = "";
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
                cleanup?.();
                reject(new Error(tr("语音转写超时", "The speech-to-text command timed out")));
            });
        }, timeoutSec * 1000);
        track?.(() => {
            finish(() => {
                child.kill();
                cleanup?.();
                reject(new Error(tr("语音转写已停止", "Voice transcription has been stopped")));
            });
        });
        child.stdout?.on("data", (d) => (out += d.toString()));
        child.stderr?.on("data", (d) => (err += d.toString()));
        child.on("error", (e: Error) => {
            finish(() => {
                cleanup?.();
                reject(e);
            });
        });
        child.on("close", (code: number | null) => {
            // Re-run cleanup on close in case Windows kept the file handle open at kill time.
            if (settled) {
                cleanup?.();
                return;
            }
            finish(() => {
                cleanup?.();
                if (code !== 0) {
                    const why = err.trim().split(/\r?\n/).slice(-3).join(" ").slice(0, 300);
                    reject(
                        new Error(
                            why ||
                                tr(
                                    `语音转写命令退出码 ${code}`,
                                    `The speech-to-text command exited with code ${code}`,
                                ),
                        ),
                    );
                    return;
                }
                const text = out.trim();
                if (!text) {
                    reject(
                        new Error(
                            tr(
                                "语音转写没有输出文字",
                                "The speech-to-text command returned no text",
                            ),
                        ),
                    );
                    return;
                }
                resolve(text);
            });
        });
        child.stdin?.end();
    });
}
