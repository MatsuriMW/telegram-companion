import type { ChannelCapabilities, CommandMenuEntry } from "../channels/channel-contract";
import { tr } from "../localization/select-interface-language";

export type CommandGroupId = "now" | "context" | "chat" | "prefs";
export type CommandAccess = "open" | "bound_private";

export interface CommandAvailability {
    companion: boolean;
    spiral: boolean;
    notify: boolean;
    agentDeck: boolean;
    voiceReady: boolean;
    privateBound: boolean;
    journalRecall: boolean;
    assess: boolean;
    hasExternalSnapshot: boolean;
    hasPendingSnapshot: boolean;
}

export interface CommandSpec {
    command: string;
    group: CommandGroupId;
    access: CommandAccess;
    visible: (a: CommandAvailability, caps: ChannelCapabilities) => boolean;
    menuDescription: (a: CommandAvailability) => string;
    helpUsage: () => string;
    helpDescription: (a: CommandAvailability) => string;
    zhHint?: () => string;
    emptyArgGuide?: () => string;
}

export const DEFAULT_CHANNEL_CAPABILITIES: ChannelCapabilities = {
    interactiveButtons: true,
    editMessage: true,
    voiceOutput: true,
    voiceInput: true,
    imageAttachment: true,
    protectContent: true,
    commandMenuSync: true,
    typingIndicator: true,
};

export function commandGroupLabel(group: CommandGroupId): string {
    switch (group) {
        case "now":
            return tr("此刻与捕捉", "Now & Capture");
        case "context":
            return tr("项目与记忆（仅限绑定私聊）", "Projects & Memory (bound DM only)");
        case "chat":
            return tr("对话与复盘", "Chat & Review");
        case "prefs":
            return tr("档案与设置", "Profile & Setup");
    }
}

export const COMMAND_GROUP_ORDER: readonly CommandGroupId[] = ["now", "context", "chat", "prefs"];

export function commandCatalog(): CommandSpec[] {
    return [
        {
            command: "now",
            group: "now",
            access: "open",
            visible: (a) => a.spiral || (a.agentDeck && a.privateBound),
            menuDescription: (a) => {
                if (a.spiral && a.agentDeck)
                    return tr("🌀 此刻态势（日程与 Agent）", "🌀 Now: schedule & live agents");
                if (a.agentDeck) return tr("🤖 Agent 实时状态", "🤖 Live agent status");
                return tr("🌀 今天的螺旋日程", "🌀 Today's spiral schedule");
            },
            helpUsage: () => "/now",
            helpDescription: (a) => {
                if (a.spiral && a.agentDeck)
                    return tr(
                        "今天的螺旋日程、剩余容量与 Agent 实时状态",
                        "Today's spiral schedule, remaining capacity & live agents",
                    );
                if (a.agentDeck)
                    return tr("Agent 实时状态与今日协作产出", "Live agent status & today's output");
                return tr("今天的螺旋日程与剩余容量", "Today's spiral schedule & capacity");
            },
            zhHint: () => "?",
        },
        {
            command: "wait",
            group: "now",
            access: "bound_private",
            visible: (a) => a.privateBound && (a.agentDeck || a.spiral || a.hasPendingSnapshot),
            menuDescription: () => tr("⏳ 等你处理与卡住的事", "⏳ Items waiting on you"),
            helpUsage: () => "/wait",
            helpDescription: () =>
                tr(
                    "正在等你回复/确认的 Agent、今日溢出任务与待决策项",
                    "Agents waiting on you, today's overflow & pending decisions",
                ),
            zhHint: () => "等你",
        },
        {
            command: "todo",
            group: "now",
            access: "open",
            visible: () => true,
            menuDescription: () => tr("☑️ 记待办：/todo 内容", "☑️ Add to-do: /todo text"),
            helpUsage: () => tr("/todo 内容", "/todo <text>"),
            helpDescription: () =>
                tr(
                    "记一条待办进日记（如 /todo 写发布说明 30m）",
                    "Add a to-do to today's note (e.g. /todo Draft notes 30m)",
                ),
            emptyArgGuide: () =>
                tr(
                    "☑️ 后面跟上待办内容，例如：/todo 核对发版清单 30m",
                    "☑️ Add the task after /todo, e.g. /todo Review release checklist 30m",
                ),
        },
        {
            command: "brief",
            group: "context",
            access: "bound_private",
            visible: (a) => a.privateBound && (a.agentDeck || a.journalRecall),
            menuDescription: () =>
                tr("📂 项目简报：/brief [项目]", "📂 Project brief: /brief [project]"),
            helpUsage: () => tr("/brief [项目]", "/brief [project]"),
            helpDescription: () =>
                tr(
                    "拉取项目简报（活跃会话、交接进度、术语与记忆）",
                    "Project brief: live sessions, handoff, glossary & memories",
                ),
            zhHint: () => "项目",
            emptyArgGuide: () =>
                tr(
                    "📂 想看哪个项目的简报？点下面按钮，或发 /brief 项目名",
                    "📂 Which project brief do you want? Pick one below or send /brief <project>",
                ),
        },
        {
            command: "recall",
            group: "context",
            access: "bound_private",
            visible: (a) =>
                a.privateBound && (a.agentDeck || a.journalRecall || a.hasExternalSnapshot),
            menuDescription: () =>
                tr("🔎 查记忆与决策：/recall 关键词", "🔎 Search memories & decisions"),
            helpUsage: () => tr("/recall [@项目] 关键词", "/recall [@project] <query>"),
            helpDescription: () =>
                tr(
                    "查 Agent Deck 长期记忆、近 30 天日记决策与授权快照",
                    "Search Agent Deck memories, 30-day decisions & snapshots",
                ),
            zhHint: () => "查记忆",
            emptyArgGuide: () =>
                tr(
                    "🔎 用法：/recall 关键词，或 /recall @项目名 关键词（例：/recall @Atlas 发布）",
                    "🔎 Usage: /recall <query> or /recall @project <query> (e.g. /recall @Atlas launch)",
                ),
        },
        {
            command: "assess",
            group: "context",
            access: "bound_private",
            visible: (a) => a.privateBound && a.assess,
            menuDescription: () => tr("🧭 评估链接或想法：/assess 内容", "🧭 Assess link or idea"),
            helpUsage: () => tr("/assess [链接] [@项目] 正文", "/assess [URL] [@project] <text>"),
            helpDescription: () =>
                tr(
                    "对照项目记忆与日记决策评估文章或想法",
                    "Evaluate a post or idea against project context",
                ),
            emptyArgGuide: () =>
                tr(
                    "🧭 用法：/assess [@项目] 正文，可在前面附上链接（例：/assess @Atlas 这套方案能省一半构建时间）",
                    "🧭 Usage: /assess [@project] <text>, optionally preceded by its URL",
                ),
        },
        {
            command: "chat",
            group: "chat",
            access: "open",
            visible: (a) => a.companion,
            menuDescription: () => tr("💬 进入对话模式", "💬 Start chat mode"),
            helpUsage: () => "/chat",
            helpDescription: () =>
                tr(
                    "进入对话，结合日记、档案与近期沉淀聊（支持 /chat voice）",
                    "Start chat mode using your profile, notes & context (/chat voice for audio)",
                ),
            zhHint: () => "对话模式",
        },
        {
            command: "voice",
            group: "chat",
            access: "open",
            visible: (a, caps) => a.companion && a.voiceReady && caps.voiceOutput,
            menuDescription: () => tr("🎙 语音对话（每句念给你听）", "🎙 Voice chat (audio replies)"),
            helpUsage: () => "/voice",
            helpDescription: () =>
                tr("语音对话模式，每句用语音回复", "Voice chat mode (replies as audio messages)"),
            zhHint: () => "语音模式",
        },
        {
            command: "record",
            group: "chat",
            access: "open",
            visible: (a) => a.companion,
            menuDescription: () => tr("📝 回到记录模式", "📝 Back to record mode"),
            helpUsage: () => "/record",
            helpDescription: () =>
                tr("回到「发什么记什么」的记录模式", "Return to record mode (save everything)"),
            zhHint: () => "退出",
        },
        {
            command: "summary",
            group: "chat",
            access: "open",
            visible: (a) => a.companion,
            menuDescription: () => tr("🌙 今日小结（不收工）", "🌙 Today's summary"),
            helpUsage: () => "/summary",
            helpDescription: () =>
                tr(
                    "今天做了什么 + 明天先做哪件（不收工）",
                    "Today's summary and tomorrow's first step (without ending the day)",
                ),
            zhHint: () => "小结",
        },
        {
            command: "review",
            group: "chat",
            access: "open",
            visible: (a) =>
                a.spiral ||
                a.notify ||
                (a.agentDeck && a.privateBound) ||
                (a.journalRecall && a.privateBound),
            menuDescription: () => tr("📊 本周复盘与回顾", "📊 Weekly review & trends"),
            helpUsage: () => tr("/review [项目]", "/review [project]"),
            helpDescription: () =>
                tr(
                    "本周日程趋势、项目投入与回顾候选",
                    "Weekly schedule trends, project effort & review candidates",
                ),
            zhHint: () => "周复盘",
        },
        {
            command: "me",
            group: "prefs",
            access: "open",
            visible: (a) => a.companion,
            menuDescription: () =>
                tr("🪞 我的档案与设置（模型/人设）", "🪞 Profile & settings (model/persona)"),
            helpUsage: () => "/me",
            helpDescription: () =>
                tr(
                    "看我的近况与当前模式，点按钮更新画像 / 切模型 / 切人设",
                    "View profile summary and switch model, persona, or mode via buttons",
                ),
        },
        {
            command: "help",
            group: "prefs",
            access: "open",
            visible: () => true,
            menuDescription: () => tr("📮 指令说明与用法", "📮 Commands & how to use"),
            helpUsage: () => "/help",
            helpDescription: () =>
                tr("查看当前可用的指令与用法", "Show available commands and usage"),
        },
    ];
}

export function commandSpec(name: string): CommandSpec | undefined {
    return commandCatalog().find((c) => c.command === name);
}

export function visibleMenuCommands(
    avail: CommandAvailability,
    caps: ChannelCapabilities = DEFAULT_CHANNEL_CAPABILITIES,
): CommandMenuEntry[] {
    const out: CommandMenuEntry[] = [];
    for (const spec of commandCatalog()) {
        if (!spec.visible(avail, caps)) continue;
        out.push({ command: spec.command, description: spec.menuDescription(avail) });
    }
    return out;
}
