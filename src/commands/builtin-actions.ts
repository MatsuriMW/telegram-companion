import { tr } from "../localization/select-interface-language";

export interface Builtin {
    key: string;
    /** 当成发了这句话，交给后面原有的指令处理。 */
    says: string;
    label: string;
    /** 要开了陪伴 / 装了螺旋日程 / 装了任务提醒才有用。 */
    needs?: "companion" | "spiral" | "notify";
}

export const builtins = (): Builtin[] => [
    {
        key: "now",
        says: "/now",
        label: tr("🌀 今天的螺旋日程", "🌀 Today's spiral schedule"),
        needs: "spiral",
    },
    {
        key: "summary",
        says: "/summary",
        label: tr("🌙 今天做了什么（不收工）", "🌙 What I did today (without ending the day)"),
        needs: "companion",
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
        label: tr("💬 进入对话模式", "💬 Start chat mode"),
        needs: "companion",
    },
    {
        key: "record",
        says: "/record",
        label: tr("📝 回到记录模式", "📝 Back to record mode"),
        needs: "companion",
    },
    {
        key: "mode",
        says: "/mode",
        label: tr("🔀 现在是哪种模式", "🔀 Which mode is on"),
        needs: "companion",
    },
    {
        key: "train",
        says: "/train",
        label: tr("🏋️ 今天练什么", "🏋️ Today's workout"),
        needs: "notify",
    },
    {
        key: "stale",
        says: "/stale",
        label: tr("🐢 拖了好几天的事", "🐢 Things put off for days"),
        needs: "notify",
    },
    {
        key: "cards",
        says: "/cards",
        label: tr("🃏 今天到期的闪卡", "🃏 Flashcards due today"),
        needs: "notify",
    },
    {
        key: "week",
        says: "/week",
        label: tr("🧭 这周做了什么（周洞察）", "🧭 What I did this week"),
        needs: "notify",
    },
    {
        key: "me",
        says: "/me",
        label: tr("🪞 你现在对我的了解", "🪞 What you know about me"),
        needs: "companion",
    },
    {
        key: "profile",
        says: "/profile",
        label: tr("🔄 现在更新对我的了解", "🔄 Update what you know about me"),
        needs: "companion",
    },
    {
        key: "model",
        says: "/model",
        label: tr("🧠 看 / 切换背后的模型", "🧠 See or switch the model"),
        needs: "companion",
    },
    {
        key: "persona",
        says: "/persona",
        label: tr("🎭 看 / 切换人设", "🎭 See or switch the persona"),
        needs: "companion",
    },
    { key: "help", says: "/help", label: tr("📮 我能做的事", "📮 What I can do") },
];

export const builtin = (key: string): Builtin | undefined => builtins().find((b) => b.key === key);
