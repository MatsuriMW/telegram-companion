import type { ChatMemoryItem, ChatState } from "../chat/chat-session";
import type { SuggestionSet } from "../profile/profile-suggestions";
import { restoreRefresh, type WeeklyRefresh } from "../profile/weekly-refresh";

export const RUNTIME_STATE_SCHEMA_VERSION = 1;
export const RUNTIME_STATE_KEYS = [
    "chat",
    "chatMemory",
    "said",
    "sugs",
    "incSugs",
    "profileUpdatedAt",
    "weeklyRefresh",
] as const;

export interface CompanionRuntimeState {
    schemaVersion: number;
    chat: ChatState | null;
    chatMemory: ChatMemoryItem[];
    said: { at: number; text: string }[];
    sugs: SuggestionSet | null;
    incSugs: SuggestionSet | null;
    profileUpdatedAt: number;
    weeklyRefresh: WeeklyRefresh | null;
}

export type StoredRuntimeState = Partial<CompanionRuntimeState> & { weeklySent?: string };

export const defaultRuntimeState = (): CompanionRuntimeState => ({
    schemaVersion: RUNTIME_STATE_SCHEMA_VERSION,
    chat: null,
    chatMemory: [],
    said: [],
    sugs: null,
    incSugs: null,
    profileUpdatedAt: 0,
    weeklyRefresh: null,
});

function hasLegacyRuntimeFields(value: StoredRuntimeState | null | undefined): boolean {
    if (!value || typeof value !== "object") return false;
    const hasOwn = (key: string): boolean =>
        Boolean(Object.prototype.hasOwnProperty.call(value, key));
    return (
        RUNTIME_STATE_KEYS.some((key) => hasOwn(key) && value[key] !== undefined) ||
        (hasOwn("weeklySent") && value.weeklySent !== undefined)
    );
}

function pickRuntimeFields(source: StoredRuntimeState): Partial<CompanionRuntimeState> {
    const out: Partial<CompanionRuntimeState> = {};
    if (source.chat !== undefined) out.chat = structuredClone(source.chat);
    if (source.chatMemory !== undefined) out.chatMemory = structuredClone(source.chatMemory);
    if (source.said !== undefined) out.said = structuredClone(source.said);
    if (source.sugs !== undefined) out.sugs = structuredClone(source.sugs);
    if (source.incSugs !== undefined) out.incSugs = structuredClone(source.incSugs);
    if (source.profileUpdatedAt !== undefined) out.profileUpdatedAt = source.profileUpdatedAt;
    if (source.weeklyRefresh !== undefined)
        out.weeklyRefresh = structuredClone(source.weeklyRefresh);
    return out;
}

export function restoreRuntimeState(
    stored: StoredRuntimeState | null,
    legacyCompanion?: StoredRuntimeState | null,
): { state: CompanionRuntimeState; migratedFromLegacy: boolean } {
    const migratedFromLegacy = !stored && hasLegacyRuntimeFields(legacyCompanion);
    const source = stored ?? (migratedFromLegacy ? legacyCompanion : null);
    const state: CompanionRuntimeState = {
        ...defaultRuntimeState(),
        ...(source ? pickRuntimeFields(source) : {}),
        schemaVersion: RUNTIME_STATE_SCHEMA_VERSION,
    };
    const legacyWeeklySent =
        source && typeof source.weeklySent === "string" ? source.weeklySent : undefined;
    restoreRefresh(state, legacyWeeklySent);
    return { state, migratedFromLegacy };
}
