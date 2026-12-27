import { privateCommands, enabled } from "../../commands/private-command";
import { TEXT_SLOT } from "../../commands/render-command-content";
import { builtin } from "../../commands/builtin-actions";
import type { CustomCommand } from "../../commands/custom-command";
import type { CompanionRuntime } from "../../plugin/companion-runtime";
import type { PluginSettings } from "../../settings/plugin-settings";
import type { App } from "obsidian";
import { spiralPlugin } from "../../integrations/nautilus-spiral";
import { notifyPlugin } from "../../integrations/nautilus-notify";
import { tr } from "../../localization/select-interface-language";
import { triggerWords } from "../../commands/trigger-words";

export interface CommandContext {
    app: App;
    settings: PluginSettings;
    companion: CompanionRuntime;
}

// 指令表：/help 回的那段，和注册到 Telegram「/」菜单里的那几条。
// 只列在这台设备上真的能用的：陪伴没开就只有收件箱的指令；依赖「螺旋日程」「任务提醒」的要装了才出现。
// 用户自己设的命令里「/」开头的也注册进菜单。

export interface Availability {
    companion: boolean;
    spiral: boolean;
    notify: boolean;
}

export function available(plugin: CommandContext): Availability {
    return {
        companion: plugin.companion.on(),
        spiral: !!spiralPlugin(plugin.app),
        notify: !!notifyPlugin(plugin.app),
    };
}

export function telegramCommands(
    plugin: CommandContext,
): { command: string; description: string }[] {
    const a = available(plugin);
    const out: { command: string; description: string }[] = [];
    if (a.spiral)
        out.push({
            command: "now",
            description: tr("🌀 今天的螺旋日程", "🌀 Today's spiral schedule"),
        });
    if (a.companion) {
        out.push(
            {
                command: "summary",
                description: tr(
                    "🌙 今天做了什么（不收工）",
                    "🌙 What I did today (without ending the day)",
                ),
            },
            { command: "chat", description: tr("💬 进入对话模式", "💬 Start chat mode") },
            {
                command: "voice",
                description: tr(
                    "🎙 语音模式（每句都用语音回）",
                    "🎙 Voice mode (replies as voice messages)",
                ),
            },
            { command: "record", description: tr("📝 回到记录模式", "📝 Back to record mode") },
            { command: "mode", description: tr("🔀 现在是哪种模式", "🔀 Which mode is on") },
        );
    }
    if (a.notify) {
        out.push(
            { command: "train", description: tr("🏋️ 今天练什么", "🏋️ Today's workout") },
            {
                command: "stale",
                description: tr("🐢 拖了好几天的事", "🐢 Things put off for days"),
            },
            { command: "cards", description: tr("🃏 今天到期的闪卡", "🃏 Flashcards due today") },
            {
                command: "week",
                description: tr("🧭 这周做了什么（周洞察）", "🧭 What I did this week"),
            },
        );
    }
    if (a.companion) {
        out.push(
            { command: "me", description: tr("🪞 你现在对我的了解", "🪞 What you know about me") },
            {
                command: "profile",
                description: tr("🔄 现在更新对我的了解", "🔄 Update what you know about me"),
            },
            {
                command: "model",
                description: tr("🧠 看 / 切换背后的模型", "🧠 See or switch the model"),
            },
            {
                command: "persona",
                description: tr("🎭 看 / 切换人设", "🎭 See or switch the persona"),
            },
        );
    }
    out.push(
        {
            command: "task",
            description: tr("☑️ 记一条待办：/task 内容", "☑️ Add a to-do: /task text"),
        },
        { command: "help", description: tr("📮 我能做的事", "📮 What I can do") },
    );
    out.push(...privateMenu(plugin));
    for (const c of menuCommands(plugin.settings.custom_commands))
        if (!out.some((o) => o.command === c.command)) out.push(c);
    return out;
}
/** One line for the "/" menu and the help text: what the command does. */
export function describe(c: CustomCommand): string {
    if (c.kind === "alias") return builtin(c.target)?.label ?? c.target;
    if (c.kind === "note")
        return c.path.trim()
            ? tr(`📌 记到 ${c.path.trim()}`, `📌 Save to ${c.path.trim()}`)
            : tr("📌 记到平时保存消息的笔记", "📌 Save to your usual note");
    const p = c.prompt.replace(TEXT_SLOT, "…").replace(/\s+/g, " ").trim();
    return "💭 " + (p.length > 60 ? p.slice(0, 60) + "…" : p || tr("问模型", "Ask the model"));
}

/** Triggers Telegram accepts as commands ("/" + up to 32 lowercase letters, digits, underscores). */
export function menuCommands(
    cmds: CustomCommand[] | undefined,
): { command: string; description: string }[] {
    const out: { command: string; description: string }[] = [];
    for (const c of cmds || []) {
        for (const w of triggerWords(c.words)) {
            const m = w.match(/^\/([a-z0-9_]{1,32})$/);
            if (m && !out.some((o) => o.command === m[1]))
                out.push({ command: m[1], description: describe(c) });
        }
    }
    return out;
}

export function privateMenu(plugin: CommandContext) {
    const labels = {
        recall: tr("查项目决策", "Find project decisions"),
        assess: tr(
            "评估正文或链接：/assess [@项目 ]正文",
            "Assess a text or link: /assess [@project ]text",
        ),
        reviewweek: tr("本周回顾候选", "Weekly candidates"),
        reed: tr("查 Reed 快照", "Search a Reed snapshot"),
        pending: tr("查看待决策状态", "See pending decisions"),
    };
    return privateCommands
        .filter((name) => enabled(plugin.settings, name))
        .map((command) => ({ command, description: labels[command] }));
}
