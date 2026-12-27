import type { App } from "obsidian";
import { decodeSnapshot, type Feed } from "../recall/authorized-snapshot";
import { queryOf } from "../recall/decision-search";
import { readVaultSource } from "../platform/read-vault-source";

export type SnapshotHealthState = "empty" | "missing" | "expired" | "invalid" | "ok";

export interface SnapshotHealth {
    state: SnapshotHealthState;
    count?: number;
    minutesLeft?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseIsoUtc(value: unknown): number | null {
    if (typeof value !== "string") return null;
    if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value)) return null;
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : null;
}

/**
 * Checks freshness, schema validity, and usable item count of an authorized v1
 * snapshot JSON file without returning any snapshot body or item excerpts.
 */
export async function inspectSnapshotHealth(
    app: App,
    rawPath: string,
    source: Feed,
    userId: string,
    excluded: string,
    now = Date.now(),
): Promise<SnapshotHealth> {
    const path = rawPath.trim();
    if (!path) return { state: "empty" };
    if (!path.endsWith(".json")) return { state: "invalid" };
    const file = app.vault.getFileByPath(path);
    if (!file || file.path !== path) return { state: "missing" };

    let raw: string;
    try {
        raw = await readVaultSource(app, file, excluded, () => true);
    } catch {
        return { state: "invalid" };
    }

    let doc: unknown;
    try {
        doc = JSON.parse(raw);
    } catch {
        return { state: "invalid" };
    }
    if (
        !isRecord(doc) ||
        (doc.private !== undefined && doc.private !== false) ||
        (doc.excluded !== undefined && doc.excluded !== false) ||
        doc.version !== 1 ||
        doc.source !== source ||
        doc.revoked !== false ||
        !userId ||
        doc.audience !== userId ||
        !Array.isArray(doc.items) ||
        doc.items.length > 500
    ) {
        return { state: "invalid" };
    }

    const refreshed = parseIsoUtc(doc.refreshedAt);
    const expires = parseIsoUtc(doc.expiresAt);
    if (refreshed === null || expires === null || refreshed > now) {
        return { state: "invalid" };
    }

    const maxAgeMs = source === "pending" ? 15 * 60_000 : 86_400_000;
    const freshUntil = Math.min(expires, refreshed + maxAgeMs);
    if (now >= freshUntil) {
        return { state: "expired" };
    }

    try {
        let probeQuery = { project: "", terms: [] as string[] };
        if (source === "nowledge") {
            if (!Array.isArray(doc.questions)) return { state: "invalid" };
            const validQuestion = doc.questions.find(
                (q): q is string => typeof q === "string" && Boolean(queryOf(q).project),
            );
            if (!validQuestion) {
                return {
                    state: "ok",
                    count: 0,
                    minutesLeft: Math.max(1, Math.floor((freshUntil - now) / 60_000)),
                };
            }
            probeQuery = queryOf(validQuestion);
        }
        const rows = decodeSnapshot(raw, source, path, userId, probeQuery, now);
        return {
            state: "ok",
            count: rows.length,
            minutesLeft: Math.max(1, Math.floor((freshUntil - now) / 60_000)),
        };
    } catch {
        return { state: "invalid" };
    }
}
