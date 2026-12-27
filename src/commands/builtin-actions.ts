import { commandSpec, type CommandAvailability } from "./command-catalog";
import { tr } from "../localization/select-interface-language";

export interface Builtin {
    key: string;
    /** 当成发了这句话，交给后面原有的指令处理。 */
    says: string;
    label: string;
    /** 要开了陪伴 / 装了螺旋日程 / 装了任务提醒才有用。 */
    needs?: "companion" | "spiral" | "notify";
}

const CATALOG_LABEL_AVAIL: CommandAvailability = {
    companion: true,
    spiral: true,
    notify: true,
    agentDeck: true,
    voiceReady: true,
    privateBound: true,
    journalRecall: true,
    assess: true,
    hasExternalSnapshot: true,
    hasPendingSnapshot: true,
};

function catalogLabel(name: string, fallback: string): string {
    return commandSpec(name)?.menuDescription(CATALOG_LABEL_AVAIL) ?? fallback;
}

export const builtins = (): Builtin[] => [
    {
        key: "now",
        says: "/now",
        label: catalogLabel("now", "🌀 Now"),
        needs: "spiral",
    },
    {
        key: "summary",
        says: "/summary",
        label: catalogLabel("summary", "🌙 Summary"),
        needs: "companion",
    },
    {
        key: "review",
        says: "/review",
        label: catalogLabel("review", "📊 Review"),
    },
    { key: "sleep", says: "睡了", label: tr("😴 收工 + 小结", "😴 End the day + summary") },
    {
        key: "wake",
        says: "起了",
        label: tr("☀️ 开始今天", "☀️ Start the day"),
        needs: "spiral",
    },
    {
        key: "meal",
        says: "去吃饭了",
        label: tr("🍚 去吃饭（暂停手上的事）", "🍚 Off to eat (pause what I'm doing)"),
        needs: "spiral",
    },
    {
        key: "workout",
        says: "去锻炼了",
        label: tr("🏃 去锻炼（暂停手上的事）", "🏃 Off to work out (pause what I'm doing)"),
        needs: "spiral",
    },
    {
        key: "nap",
        says: "午睡",
        label: tr("😴 午睡（暂停手上的事）", "😴 Nap (pause what I'm doing)"),
        needs: "spiral",
    },
    {
        key: "back",
        says: "回来了",
        label: tr("↩️ 回来了（切回暂停的事）", "↩️ Back (resume what was paused)"),
        needs: "spiral",
    },
    {
        key: "chat",
        says: "/chat",
        label: catalogLabel("chat", "💬 Chat"),
        needs: "companion",
    },
    {
        key: "voice",
        says: "/voice",
        label: catalogLabel("voice", "🎙 Voice"),
        needs: "companion",
    },
    {
        key: "record",
        says: "/record",
        label: catalogLabel("record", "📝 Record"),
        needs: "companion",
    },
    {
        key: "me",
        says: "/me",
        label: catalogLabel("me", "🪞 Me"),
        needs: "companion",
    },
    {
        key: "mode",
        says: "模式",
        label: tr("🔀 现在是哪种模式", "🔀 Which mode is on"),
        needs: "companion",
    },
    {
        key: "train",
        says: "今天练什么",
        label: tr("🏋️ 今天练什么", "🏋️ Today's workout"),
        needs: "notify",
    },
    {
        key: "stale",
        says: "拖延",
        label: tr("🐢 拖了好几天的事", "🐢 Things put off for days"),
        needs: "notify",
    },
    {
        key: "cards",
        says: "闪卡",
        label: tr("🃏 今天到期的闪卡", "🃏 Flashcards due today"),
        needs: "notify",
    },
    {
        key: "week",
        says: "周洞察",
        label: tr("🧭 这周做了什么（周洞察）", "🧭 What I did this week"),
        needs: "notify",
    },
    {
        key: "profile",
        says: "更新画像",
        label: tr("🔄 现在更新对我的了解", "🔄 Update what you know about me"),
        needs: "companion",
    },
    {
        key: "model",
        says: "模型",
        label: tr("🧠 看 / 切换背后的模型", "🧠 See or switch the model"),
        needs: "companion",
    },
    {
        key: "persona",
        says: "人设",
        label: tr("🎭 看 / 切换人设", "🎭 See or switch the persona"),
        needs: "companion",
    },
    { key: "help", says: "/help", label: catalogLabel("help", "📮 Help") },
];

export const builtin = (key: string): Builtin | undefined => builtins().find((b) => b.key === key);
