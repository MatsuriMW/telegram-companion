import { tr } from "../localization/select-interface-language";
import type { ChatMemoryItem } from "../chat/chat-session";
import type { CompanionSettings } from "../settings/companion-settings";
import type { CompanionRuntimeState } from "../settings/companion-runtime-state";
import type { SuggestionSet } from "./profile-suggestions";
import {
    scheduledPeriod,
    refreshStatus,
    type WeeklyRefresh,
    type RefreshFailure,
} from "./weekly-refresh";
import { moment } from "obsidian";

export interface ProfileResult {
    ok: boolean;
    msg?: string;
    skipped?: boolean;
    noted?: boolean;
}

export interface RefreshWork {
    cfg: CompanionSettings;
    state: CompanionRuntimeState;
    recipient: () => number | undefined;
    persist: () => Promise<void>;
    prepare: (
        chat: ChatMemoryItem[],
    ) => Promise<{ result: SuggestionSet; write: () => Promise<void> }>;
    deliver: (set: SuggestionSet) => Promise<boolean>;
}

export class ProfileFailure extends Error {
    constructor(readonly kind: RefreshFailure) {
        super(kind);
    }
}

export function resendable(
    c: CompanionSettings,
    rt: CompanionRuntimeState,
    recipient: number | undefined,
) {
    const state = rt.weeklyRefresh;
    if (
        !state ||
        state.phase !== "applied" ||
        state.delivery === "sent" ||
        !recipient ||
        state.recipient !== recipient ||
        state.path !== c.profilePath ||
        state.id !== rt.sugs?.resultId
    )
        return null;
    return state.id;
}

export async function deliverProfile(
    work: Pick<RefreshWork, "cfg" | "recipient" | "persist" | "deliver">,
    state: WeeklyRefresh,
    set: SuggestionSet,
): Promise<ProfileResult> {
    state.delivery = "pending";
    try {
        await work.persist();
        const sent =
            !!state.recipient &&
            state.recipient === work.recipient() &&
            state.path === work.cfg.profilePath &&
            (await work.deliver(set).catch(() => false));
        state.delivery = sent ? "sent" : "failed";
        await work.persist();
        return { ok: true, msg: refreshStatus(state) };
    } catch {
        state.delivery = "pending";
        return {
            ok: false,
            msg: tr(
                "设置保存失败，请核对档案和投递记录",
                "Settings could not be saved. Check the note and delivery history",
            ),
        };
    }
}

export async function refreshProfile(work: RefreshWork, manual: boolean): Promise<ProfileResult> {
    const { cfg: c, state: rt } = work;
    const previous = rt.weeklyRefresh;
    const period = scheduledPeriod(c.weeklyUpdateAt);
    const state: WeeklyRefresh = {
        id: crypto.randomUUID(),
        period,
        startedAt: Date.now(),
        attempts: period && previous?.period === period ? previous.attempts + 1 : 1,
        phase: "generating",
        recipient: work.recipient(),
        path: c.profilePath,
    };
    const snapshot = rt.chatMemory.slice();
    const useChat = c.useChat;
    rt.weeklyRefresh = state;
    try {
        await work.persist();
        const { result, write } = await work.prepare(useChat ? snapshot : []);
        if (c.profilePath !== state.path || useChat !== c.useChat)
            throw new ProfileFailure("conflict");
        state.phase = "writing";
        await work.persist();
        await write();
        state.phase = "applied";
        rt.profileUpdatedAt = state.appliedAt = Date.now();
        const consumed = new Set(snapshot);
        rt.chatMemory = rt.chatMemory.filter((entry) => !consumed.has(entry));
        result.kind = manual ? "manual" : "week";
        result.resultId = state.id;
        rt.sugs = result;
        return deliverProfile(work, state, result);
    } catch (error) {
        state.phase = "failed";
        state.failure = error instanceof ProfileFailure ? error.kind : "storage";
        if (state.failure === "temporary" && state.attempts < 2 && period)
            state.retryAt = moment().add(10, "minutes").valueOf();
        try {
            await work.persist();
        } catch {
            state.failure = "storage";
        }
        return { ok: false, msg: refreshStatus(state) };
    }
}

// Full refreshes refuse to race. Chat digests and button callbacks re-read their inputs on admission.
export class ProfileWrites {
    private tail = Promise.resolve();
    private queued = 0;
    get busy() {
        return this.queued > 0;
    }
    run<T>(work: () => Promise<T>) {
        this.queued++;
        const result = this.tail.then(work).finally(() => {
            this.queued--;
        });
        this.tail = result.then(
            () => {},
            () => {},
        );
        return result;
    }
}
