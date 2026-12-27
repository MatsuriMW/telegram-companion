import { reviewSuggestion, parseProfileOut, type SuggestionSet } from "./profile-suggestions";
import { mergeChatFacts } from "./merge-chat-facts";
import { extraNotesText } from "./read-reference-notes";
import { requireNoteBody } from "../journal/markdown-frontmatter";
import {
    type RefreshWork,
    refreshProfile,
    deliverProfile,
    type ProfileResult,
    resendable,
    ProfileFailure,
    ProfileWrites,
} from "./refresh-profile";
import type { JournalDate, JournalContext } from "../journal/collect-journal-context";
import type { ChatMemoryItem, Mood } from "../chat/chat-session";
import { tr } from "../localization/select-interface-language";
import { profileMessage } from "./profile-review-message";
import { refreshStatus } from "./weekly-refresh";
import type { ProfileNote } from "./profile-note";
import type { CompanionSettings } from "../settings/companion-settings";
import type { CompanionRuntimeState } from "../settings/companion-runtime-state";
import type { InlineKeyboard } from "../telegram/delivery/send-owner-message";
import { type App, moment } from "obsidian";

export interface ProfileOperations {
    disposed(): boolean;
    recipient(): number | undefined;
    save(): Promise<void>;
    send(html: string, markup: InlineKeyboard | null): Promise<boolean>;
    llm(prompt: string, timeoutSec?: number): Promise<string>;
}
export class ProfileWorkflow {
    constructor(
        private app: App,
        private cfg: CompanionSettings,
        private state: CompanionRuntimeState,
        private note: ProfileNote,
        private journal: JournalContext,
        private ops: ProfileOperations,
    ) {}
    private readonly writes = new ProfileWrites();
    private refreshing = false;
    private chatLines(items: { at: number; text: string; mood: Mood }[]): string {
        const label = (m: Mood) => (m === "low" ? "情绪不好" : m === "happy" ? "开心" : "闲聊");
        return items
            .map((x) => `${moment(x.at).format("MM-DD HH:mm")}（${label(x.mood)}）${x.text}`)
            .join("\n");
    }
    profileStatus() {
        return refreshStatus(this.state.weeklyRefresh, this.refreshing);
    }
    private profileDelivery() {
        return {
            cfg: this.cfg,
            state: this.state,
            recipient: () => (this.ops.disposed() ? undefined : this.ops.recipient()),
            persist: () => {
                if (this.ops.disposed()) throw new ProfileFailure("storage");
                return this.ops.save();
            },
            deliver: async (set: SuggestionSet) => {
                const m = profileMessage(set);
                return this.ops.send(m.text, m.markup);
            },
        };
    }
    resendableId() {
        return this.writes.busy ? null : resendable(this.cfg, this.state, this.ops.recipient());
    }
    async resendProfile(id: string): Promise<ProfileResult> {
        if (!id || this.resendableId() !== id)
            return { ok: false, msg: tr("这次更新无法补发", "This refresh cannot be resent") };
        return this.writes.run(async () => {
            const state = this.state.weeklyRefresh;
            const set = this.state.sugs;
            if (!state || !set || id !== resendable(this.cfg, this.state, this.ops.recipient()))
                return { ok: false, msg: tr("已过期", "Expired") };
            this.refreshing = true;
            try {
                return await deliverProfile(this.profileDelivery(), state, set);
            } finally {
                this.refreshing = false;
            }
        });
    }
    async profileUpdate({ manual = false } = {}): Promise<ProfileResult> {
        if (this.writes.busy || this.ops.disposed())
            return {
                ok: false,
                msg: tr("档案处理中，请稍后再试", "Profile busy, try again later"),
            };
        this.refreshing = true;
        try {
            const day = this.journal.dayAt();
            return await this.writes.run(() =>
                refreshProfile(
                    {
                        ...this.profileDelivery(),
                        prepare: (chat) => this.prepareProfile(chat, day),
                    },
                    manual,
                ),
            );
        } finally {
            this.refreshing = false;
        }
    }
    private async prepareProfile(
        snapshot: ChatMemoryItem[],
        day: JournalDate,
    ): ReturnType<RefreshWork["prepare"]> {
        const c = this.cfg;
        const f = this.note.profileFile();
        if (!f) throw new ProfileFailure("missing");
        const profile = requireNoteBody(await this.app.vault.read(f));
        const days = (await this.journal.collect(day, "week")).filter(Boolean);
        const extra = await extraNotesText(this.app, this.cfg);
        const facts = await this.journal.extraFacts(day, "week");
        const chats = this.chatLines(snapshot);
        const sections = this.note.profileSections(profile);
        const prompt = `你在维护一份「陪伴档案」：它是一个陪伴型 Telegram 机器人对他的长期了解，机器人每次回他之前都会先读它。下面是档案现在的全文，以及他这一周的各种记录。

【档案全文】
${profile}

【这一周的日记摘要】（DONE 或 [x] 做完、TODO 或 [ ] 没做、FAILED 没做成）
${days.join("\n\n") || "（没有）"}

【他让你额外参考的笔记】
${extra || "（没有）"}

【作息、训练等数据】
${facts.map((x) => "- " + x).join("\n") || "（没有）"}

【这周在对话模式里他对机器人说过的话】
${chats || "（没有）"}

任务一：重写档案末尾的「🔄 近况」一节。5～8 条，每条一行、以 emoji 开头，依次覆盖：💼 最近在忙什么（具体项目）、🌡 这周的状态和压力来源、🎉 这周开心或有成就感的事、📚 最近在钻研 / 学习什么、😴 作息和身体、🫶 和在乎的人有关的近况（只写他自己写下的）、📈 和档案里上一版近况相比的变化。没有材料的那一条就不写。要具体、引用事实，不评价他、不给建议、不写心理诊断。
任务二：只有当这周的记录里出现了**稳定、长期**的新信息（新的压力模式、他喜欢或讨厌的被回应方式、新的口头禅、重要的人或长期目标），才给出最多 3 条「建议补进档案」的内容，每条一句话，注明放进哪一节（只能是：${sections.join("、")}），不能和档案已有内容重复。没有就留空，宁缺毋滥。
不要写进日记里别人说的话、摘抄转述的内容、第三方的隐私。用${c.lang}写。

严格按这个格式输出，不要别的话：
<<<近况>>>
- 💼 ……
<<<建议>>>
- 节名｜内容`;
        if (this.ops.disposed() || f.path !== c.profilePath || (snapshot.length && !c.useChat))
            throw new ProfileFailure("conflict");
        let out: string;
        try {
            out = await this.ops.llm(prompt, 300);
        } catch (error) {
            const temporary =
                error instanceof Error &&
                /(?:timed out|timeout|超时|ECONNRESET|EAI_AGAIN|(?:Model API|模型接口) (?:429|5\d\d)\b)/i.test(
                    error.message,
                );
            throw new ProfileFailure(temporary ? "temporary" : "model");
        }
        const { recent, sugs } = parseProfileOut(out, sections, 8, 3);
        if (!recent.length) throw new ProfileFailure("format");
        return {
            result: {
                kind: "week",
                profilePath: f.path,
                lines: recent,
                items: sugs.map((x) => ({ ...x, id: crypto.randomUUID() })),
                done: {},
            },
            write: () => this.note.writeRecent(f, recent, profile),
        };
    }
    async digestChat({ force = false } = {}): Promise<ProfileResult> {
        return this.writes.run(() => this.mergePendingChat(force));
    }
    private async mergePendingChat(force: boolean): Promise<ProfileResult> {
        const c = this.cfg;
        const rt = this.state;
        const pend = rt.chatMemory.filter((item) => !item.d);
        const chars = pend.reduce((n, x) => n + x.text.length, 0);
        if (
            this.ops.disposed() ||
            rt.weeklyRefresh?.phase === "writing" ||
            !c.incUpdate ||
            !c.useChat ||
            !pend.length ||
            (!force && chars < c.incMinChars)
        ) {
            return { ok: false, skipped: true };
        }
        const f = this.note.profileFile();
        if (!f) return { ok: false, msg: tr("没找到陪伴档案", "No profile note found") };

        try {
            const recipient = this.ops.recipient();
            const profile = requireNoteBody(await this.app.vault.read(f));
            const sections = this.note.profileSections(profile);
            const prompt = `你在维护一份「陪伴档案」：它是一个陪伴型 Telegram 机器人对他的长期了解，机器人每次回他之前都会先读它。他刚结束了一段和机器人的对话。下面是档案现在的全文，和这段对话里他说过的话（只有他说的，没有机器人的回复）。

【档案全文】
${profile}

【他刚才说的】
${this.chatLines(pend)}

任务一：把这些话里**新出现、档案里还没有**的事实并进档案末尾的「🔄 近况」。只输出需要改写或新增的行：改写某一行，就用那一行开头的 emoji 开头，写出改好后的整行（原来仍然成立的内容要保留）；是新的一类信息，就换一个贴切的 emoji 另起一行。单纯的情绪宣泄、寒暄、对机器人下的指令、档案里已经有的内容，都不算新信息。没有新信息就留空。最多 3 行，要具体、引用他的原话或事实，不评价他、不给建议、不写心理诊断。
任务二：只有当这些话里出现了**稳定、长期**的新信息（新的压力模式、他喜欢或讨厌的被回应方式、新的口头禅、重要的人或长期目标），才给出最多 2 条「建议补进档案」的内容，每条一句话，注明放进哪一节（只能是：${sections.join("、")}），不能和档案已有内容重复。没有就留空，宁缺毋滥。
不要写进他转述的别人的话和第三方的隐私。用${c.lang}写。

严格按这个格式输出，不要别的话：
<<<近况>>>
- 💼 ……
<<<建议>>>
- 节名｜内容`;
            if (this.ops.disposed() || !c.useChat || !c.incUpdate || c.profilePath !== f.path)
                throw new ProfileFailure("conflict");
            const out = await this.ops.llm(prompt, 200);
            const { recent: changed, sugs } = parseProfileOut(out, sections, 3, 2);
            if (this.ops.disposed() || !c.useChat || !c.incUpdate || c.profilePath !== f.path)
                throw new ProfileFailure("conflict");
            if (changed.length) {
                await this.note.writeRecent(
                    f,
                    mergeChatFacts(this.note.recentLines(profile), changed),
                    profile,
                );
                rt.profileUpdatedAt = Date.now();
            }
            for (const x of pend) x.d = 1;
            const noted = changed.length > 0 || sugs.length > 0;
            if (noted)
                rt.incSugs = {
                    kind: "inc",
                    profilePath: f.path,
                    lines: changed,
                    items: sugs.map((x) => ({ ...x, id: crypto.randomUUID() })),
                    done: {},
                };
            await this.ops.save();
            if (noted && rt.incSugs) {
                const m = profileMessage(rt.incSugs);
                if (
                    this.ops.disposed() ||
                    !recipient ||
                    recipient !== this.ops.recipient() ||
                    !(await this.ops.send(m.text, m.markup))
                )
                    return {
                        ok: false,
                        noted,
                        msg: tr("整理好了，未送达", "Processed, delivery failed"),
                    };
            }
            return { ok: true, noted };
        } catch {
            return {
                ok: false,
                msg: tr("整理失败，请核对档案", "Unable to finish. Check the profile"),
            };
        }
    }
    review(act: string, id: string) {
        return this.writes.run(() =>
            reviewSuggestion(
                { app: this.app, cfg: this.cfg, state: this.state, note: this.note, ops: this.ops },
                act,
                id,
            ),
        );
    }
}
