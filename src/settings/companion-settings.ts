import type { SuggestionSet } from "../profile/profile-suggestions";
import type { ChatMemoryItem, ChatState } from "../chat/chat-session";
import type { Backend } from "../models/model-backends";
import type { WeeklyRefresh } from "../profile/weekly-refresh";
import { defaultPersonaPath } from "../chat/persona-note";
import { defaultProfilePath } from "../profile/profile-note";
import { tr } from "../localization/select-interface-language";

export type VoiceMode = "off" | "button" | "always";
/** An instant reply to one of the user's own catchphrases (no model call). */
export interface Quip {
    /** Trigger words, separated by commas. */
    words: string;
    /** hello: greet with today's status · echo: say it back, once more · reply: pick one of `replies`. */
    kind: "hello" | "echo" | "reply";
    /** For kind "reply": one reply per line. */
    replies: string;
    /** Enter chat mode afterwards. */
    chat: boolean;
    /** Saying this means the user is in a good mood. */
    happy: boolean;
}

export interface CompanionSettings {
    enabled: boolean;
    profilePath: string;
    /** 人设：让它扮演一个角色。personaPath 是一篇笔记或一个文件夹（里面每篇是一个角色）。 */
    personaOn: boolean;
    personaPath: string;
    /** 文件夹里现在用的是哪一篇（路径）。 */
    personaActive: string;
    lang: string;
    mascot: string;
    quipsOn: boolean;
    quips: Quip[];
    /** 进入对话模式的说法，逗号隔开：消息以它开头就进入。 */
    chatWords: string;
    chatIdleMin: number;
    weeklyUpdate: boolean;
    weeklyUpdateAt: string;
    useChat: boolean;
    incUpdate: boolean;
    incMinChars: number;
    extraNotes: string;
    backend: Backend;
    cliPath: string;
    cliModel: string;
    anthropicKey: string;
    anthropicModel: string;
    openaiBase: string;
    openaiKey: string;
    openaiModel: string;
    /** 主后端报错时自动换过去重试的后端；空着就是不用 */
    fallback: Backend | "";
    /** 陪聊回复要不要念成语音：off 不念 · button 回复下面放一个 🔊 按钮 · always 每条都念 */
    voiceMode: VoiceMode;
    /** 配音命令：{out} 是要写出的音频文件（OGG Opus），要念的字从标准输入给，或者写 {text} 当参数给 */
    voiceCommand: string;
    // runtime state
    chat: ChatState | null;
    chatMemory: ChatMemoryItem[];
    said: { at: number; text: string }[];
    sugs: SuggestionSet | null;
    incSugs: SuggestionSet | null;
    profileUpdatedAt: number;
    weeklyRefresh: WeeklyRefresh | null;
}

export const defaultQuips = (): Quip[] => [
    {
        words: "你好, hi, hello, hey, 嗨, 在吗, 在不在",
        kind: "hello",
        replies: "",
        chat: true,
        happy: false,
    },
    {
        words: "谢谢, 谢啦, 多谢, thanks, thx, thank you",
        kind: "reply",
        replies: tr(
            "不客气呀 🫶\n嘿嘿，收到 💚\n我一直在 🫂",
            "Anytime 🫶\nGot it 💚\nI'm always here 🫂",
        ),
        chat: false,
        happy: false,
    },
];

export const defaultCompanionSettings = (): CompanionSettings => ({
    enabled: true,
    profilePath: defaultProfilePath(),
    personaOn: false,
    personaPath: defaultPersonaPath(),
    personaActive: "",
    lang: tr("中文", "English"),
    mascot: "✨",
    quipsOn: true,
    quips: defaultQuips(),
    chatWords: tr(
        "对话模式, 让我们来对话吧, 我们来对话吧, 对话一下, 我想问你, 问你个事, 陪我聊聊, 陪我聊天",
        "chat mode, let's talk, let's chat, I want to ask you, can I ask you",
    ),
    chatIdleMin: 20,
    weeklyUpdate: true,
    weeklyUpdateAt: "22:30",
    useChat: true,
    incUpdate: true,
    incMinChars: 150,
    extraNotes: "",
    backend: "cli",
    cliPath: "~/.local/bin/claude",
    cliModel: "",
    anthropicKey: "",
    anthropicModel: "claude-sonnet-5-5",
    openaiBase: "",
    openaiKey: "",
    openaiModel: "",
    fallback: "",
    voiceMode: "off",
    voiceCommand: "",
    chat: null,
    chatMemory: [],
    said: [],
    sugs: null,
    incSugs: null,
    profileUpdatedAt: 0,
    weeklyRefresh: null,
});
