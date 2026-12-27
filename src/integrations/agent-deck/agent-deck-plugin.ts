import type { App } from "obsidian";
import { installed } from "../installed-plugin";
import { allowedPath } from "../../platform/read-vault-source";
import { isUserIgnored, mergeExcluded } from "./vault-privacy-filter";

export interface AgentDeckSession {
    key?: string;
    sid?: string;
    agent?: string;
    title?: string;
    state?: string;
    liveState?: string;
    rawState?: string;
    project?: string;
    cwd?: string;
    lastAt?: number;
    updatedAt?: number;
    pinned?: boolean;
}

export interface AgentDeckSnapshotGroup {
    id?: string;
    name?: string;
    tone?: string | null;
    attention?: boolean;
    running?: number;
    waiting?: number;
    issue?: number;
    sessions?: AgentDeckSnapshotSession[];
}

export interface AgentDeckSnapshotSession {
    id?: string;
    sid?: string;
    agent?: string;
    agentShort?: string;
    title?: string;
    project?: string;
    state?: string;
    stateLabel?: string;
    keyword?: string;
    step?: string;
    ago?: string;
    lastAt?: number;
    pinned?: boolean;
}

export interface AgentDeckSnapshot {
    schemaVersion?: number;
    source?: string;
    today?: string;
    short?: string;
    summary?: string;
    usage?: string;
    running?: number;
    waiting?: number;
    stats?: Array<{ label: string; value: string }>;
    projectGroups?: AgentDeckSnapshotGroup[];
    statusGroups?: AgentDeckSnapshotGroup[];
    sessions?: AgentDeckSnapshotSession[];
    updatedAt?: number;
}

export interface AgentDeckRecentQuestion {
    text?: string;
    parentTitle?: string;
    project?: string;
    agent?: string;
    date?: string;
    ts?: number;
    isBtw?: boolean;
    path?: string;
}

export interface AgentDeckParsedMemory {
    id?: string;
    title?: string;
    description?: string;
    text?: string;
    kind?: string;
    status?: string;
    state?: string;
    project?: string;
    projectLink?: string;
    domain?: string;
    date?: string;
    source?: string;
    verified?: unknown;
    private?: boolean;
    excluded?: boolean;
    tags?: string[];
    concepts?: string[];
}

export interface AgentDeckContextCore {
    readPluginConfig?: (
        vaultPath: string,
        opts?: { configDir?: string },
    ) => Record<string, unknown>;
    memoryDirOf?: (vaultPath: string, opts?: { configDir?: string }) => string;
    sharedMemoryDirOf?: (vaultPath: string, opts?: { configDir?: string }) => string;
    excludedDirsOf?: (vaultPath: string, opts?: { configDir?: string }) => string[];
    parseMemoryFile?: (content: string) => AgentDeckParsedMemory | null;
    parseFrontmatter?: (content: string) => Record<string, unknown> | null;
}

export interface AgentDeckApi {
    version: number;
    getSessions?: (opts?: { hours?: number }) => AgentDeckSession[];
    getSnapshot?: (opts?: { includeLive?: boolean; hours?: number }) => AgentDeckSnapshot;
    getRecentQuestions?: (opts?: { days?: number; limit?: number }) => AgentDeckRecentQuestion[];
    contextCore?: AgentDeckContextCore;
}

export interface AgentDeckPlugin {
    api?: AgentDeckApi;
    settings?: Record<string, unknown>;
}

const WAIT_STATES = new Set([
    "needs-approval",
    "needok",
    "wait",
    "waiting",
    "error",
    "errored",
    "limit",
    "hitlimit",
]);

export function agentDeckPlugin(app: App): AgentDeckPlugin | null {
    const p = installed<AgentDeckPlugin>(app, "agent-deck");
    return p && p.api?.version === 1 ? p : null;
}

export function isAgentDeckWaitingState(state: string | undefined): boolean {
    return !!state && WAIT_STATES.has(state.trim().toLowerCase());
}

export function readAgentDeckLive(app: App, hours = 12): AgentDeckSnapshot | null {
    const p = agentDeckPlugin(app);
    if (!p?.api?.getSnapshot) return null;
    try {
        const snap = p.api.getSnapshot({ includeLive: true, hours });
        if (!snap || typeof snap !== "object") return null;
        return snap;
    } catch {
        return null;
    }
}

export function readAgentDeckSessions(app: App, hours = 24): AgentDeckSession[] {
    const p = agentDeckPlugin(app);
    if (!p?.api?.getSessions) return [];
    try {
        const rows = p.api.getSessions({ hours });
        return Array.isArray(rows) ? rows : [];
    } catch {
        return [];
    }
}

export function readAgentDeckQuestions(
    app: App,
    opts?: { days?: number; limit?: number; excluded?: string },
): AgentDeckRecentQuestion[] {
    const p = agentDeckPlugin(app);
    if (!p?.api?.getRecentQuestions) return [];
    const unionExcluded = mergeExcluded(app, p, opts?.excluded ?? "");
    try {
        const raw = p.api.getRecentQuestions({
            days: opts?.days ?? 7,
            limit: opts?.limit ?? 20,
        });
        if (!Array.isArray(raw)) return [];
        return raw.filter((q) => {
            if (!q || typeof q.text !== "string" || !q.text.trim()) return false;
            // Fail closed: entries without a verifiable vault path cannot bypass exclusion filters.
            if (typeof q.path !== "string" || !q.path.trim()) return false;
            if (!allowedPath(q.path, unionExcluded) || isUserIgnored(app, q.path)) return false;
            return true;
        });
    } catch {
        return [];
    }
}
