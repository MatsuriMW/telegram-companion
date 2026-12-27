import type { CommandMenuEntry } from "../channels/channel-contract";
import type { CustomCommand } from "./custom-command";
import { builtin } from "./builtin-actions";
import { TEXT_SLOT } from "./render-command-content";
import { triggerWords } from "./trigger-words";
import { tr } from "../localization/select-interface-language";

export function describeCustomCommand(c: CustomCommand): string {
    if (c.kind === "alias") return builtin(c.target)?.label ?? c.target;
    if (c.kind === "note")
        return c.path.trim()
            ? tr(`📌 记到 ${c.path.trim()}`, `📌 Save to ${c.path.trim()}`)
            : tr("📌 记到平时保存消息的笔记", "📌 Save to your usual note");
    const p = c.prompt.replace(TEXT_SLOT, "…").replace(/\s+/g, " ").trim();
    return "💭 " + (p.length > 60 ? p.slice(0, 60) + "…" : p || tr("问模型", "Ask the model"));
}

export function customMenuCommands(cmds: CustomCommand[] | undefined): CommandMenuEntry[] {
    const out: CommandMenuEntry[] = [];
    for (const c of cmds || []) {
        for (const w of triggerWords(c.words)) {
            const m = w.match(/^\/([a-z0-9_]{1,32})$/);
            if (m && !out.some((o) => o.command === m[1]))
                out.push({ command: m[1], description: describeCustomCommand(c) });
        }
    }
    return out;
}
