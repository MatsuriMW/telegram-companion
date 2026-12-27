import { tr } from "../localization/select-interface-language";
import { moodOf } from "./detect-mood";
import { ChatTurnQueue } from "./chat-turn-queue";
import type { composeReply } from "./compose-reply";
import type { ProfileResult } from "../profile/refresh-profile";
import type { CompanionSettings } from "../settings/companion-settings";
import type { CompanionRuntimeState } from "../settings/companion-runtime-state";

export type Mood = "low" | "happy" | "chat";

export interface ChatTurn {
    who: string;
    text: string;
}

export interface ChatState {
    mode: "explicit" | "auto";
    mood: Mood;
    since: number;
    last: number;
    history: ChatTurn[];
    n: number;
    /** 语音模式：这段对话里每条回复都只发语音 */
    voice?: boolean;
}

export interface ChatMemoryItem {
    at: number;
    text: string;
    mood: Mood;
    /** Already folded into the profile by the after-chat digest. */
    d?: number;
}

export class ChatSession {
    private queue = new ChatTurnQueue();
    constructor(
        private cfg: CompanionSettings,
        private state: CompanionRuntimeState,
        private saveSoon: () => void,
        private digestChat: () => Promise<ProfileResult>,
        private compose: (
            text: string,
            history: ChatTurn[],
            mood: Mood,
        ) => ReturnType<typeof composeReply>,
    ) {}
    /** 现在是否在对话模式（auto 超时也算 false，等 tick 或下一句收尾）。 */
    chatActive(): "explicit" | "auto" | false {
        const c = this.state.chat;
        if (!c) return false;
        if (c.mode === "auto" && Date.now() - c.last > this.cfg.chatIdleMin * 60e3) return false;
        return c.mode;
    }
    async chatStart(mode: "explicit" | "auto", mood: Mood = "chat"): Promise<ChatState> {
        const c = this.state.chat;
        if (c && this.chatActive()) {
            if (mode === "explicit") c.mode = "explicit";
            c.last = Date.now();
            this.saveSoon();
            return c;
        }
        if (c) await this.chatEnd(); // 超时还没收尾的那段先收掉
        this.state.chat = { mode, mood, since: Date.now(), last: Date.now(), history: [], n: 0 };
        this.saveSoon();
        return this.state.chat;
    }
    clearPending(): void {
        this.queue.clear();
    }
    /** 对话结束（退出、超时、收工）：收尾，并看这段话的信息量够不够整理进档案（在后台做，不让人等）。 */
    async chatEnd(): Promise<ChatState | null> {
        this.queue.clear();
        const c = this.state.chat;
        if (!c) return null;
        this.state.chat = null;
        this.saveSoon();
        if (c.n) this.digestChat().catch(() => console.error("[telegram-companion] 增量整理画像"));
        return c;
    }
    /** 对话模式里的一句：经串行队列避免并发覆盖 history，排队期间的多句合并为一次请求。 */
    async chatReply(text: string): Promise<string | null> {
        const result = await this.queue.enqueue(text, async (mergedText) => {
            const cfg = this.cfg;
            const state = this.state;
            const c = state.chat || (await this.chatStart("auto"));
            const idleLong = c.mode === "explicit" && Date.now() - c.last > 6 * 3600e3;
            c.last = Date.now();
            const mood = moodOf(cfg, mergedText) || c.mood || "chat";
            const r = await this.compose(mergedText, c.history, mood);
            if (state.chat !== c) return null;
            c.history = r.history;
            if (mood !== "chat") c.mood = mood;
            c.n = (c.n || 0) + 1;
            if (cfg.useChat && (cfg.weeklyUpdate || cfg.incUpdate)) {
                // 给更新陪伴档案用，不进日记
                state.chatMemory = [
                    ...(state.chatMemory || []),
                    { at: Date.now(), text: String(mergedText).slice(0, 300), mood },
                ].slice(-300);
            }
            c.last = Date.now();
            this.saveSoon();
            return (
                r.html +
                (idleLong
                    ? tr(
                          "\n\n<i>（还在对话模式，说「退出」回到记录模式）</i>",
                          "\n\n<i>(Still in chat mode; send /record to go back to recording)</i>",
                      )
                    : "")
            );
        });
        return result.cancelled ? null : result.value;
    }
    async closeIdle() {
        const cfg = this.cfg;
        const c = this.state.chat;
        if (c && c.mode === "auto" && !this.chatActive()) {
            const ended = await this.chatEnd();
            if (ended && ended.n) {
                return tr(
                    `📝 ${cfg.chatIdleMin} 分钟没说话，我先回到记录模式啦 ${cfg.mascot || ""}\n想接着聊就再找我`,
                    `📝 No messages for ${cfg.chatIdleMin} minutes, so I'm back in record mode ${cfg.mascot || ""}\nCome find me if you want to keep talking`,
                );
            }
        }
        return null;
    }
}
