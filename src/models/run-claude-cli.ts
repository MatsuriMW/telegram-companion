import type { CompanionSettings } from "../settings/companion-settings";
import { tr } from "../localization/select-interface-language";
import { spawnDesktopCommand } from "../platform/desktop-process-environment";
import { Platform } from "obsidian";

interface CliReply {
    is_error?: boolean;
    result?: string;
}

export function callCli(c: CompanionSettings, prompt: string, timeoutSec: number): Promise<string> {
    if (!Platform.isDesktopApp) {
        return Promise.reject(
            new Error(tr("命令行后端只能在桌面端用", "The CLI backend only works on desktop")),
        );
    }
    return new Promise((resolve, reject) => {
        const args = [
            "-p",
            "--output-format",
            "json",
            "--no-session-persistence",
            "--strict-mcp-config",
            "--tools",
            "",
        ];
        if (c.cliModel) args.push("--model", c.cliModel);
        const child = spawnDesktopCommand(c.cliPath || "claude", args);
        let out = "";
        let err = "";
        child.stdout?.on("data", (d) => (out += d.toString()));
        child.stderr?.on("data", (d) => (err += d.toString()));
        const timer = window.setTimeout(() => {
            child.kill();
            reject(new Error(tr("claude 超时", "claude timed out")));
        }, timeoutSec * 1000);
        child.on("error", (e: Error) => {
            window.clearTimeout(timer);
            reject(e);
        });
        child.on("close", (code: number | null) => {
            window.clearTimeout(timer);
            let d: CliReply;
            try {
                d = JSON.parse(out) as CliReply;
            } catch {
                return reject(
                    new Error(
                        (
                            err ||
                            out ||
                            tr(`claude 退出码 ${code}`, `claude exited with code ${code}`)
                        )
                            .trim()
                            .slice(0, 300),
                    ),
                );
            }
            if (d.is_error)
                return reject(
                    new Error(String(d.result || tr("claude 出错", "claude failed")).slice(0, 300)),
                );
            resolve(String(d.result || "").trim());
        });
        child.stdin?.write(prompt);
        child.stdin?.end();
    });
}
