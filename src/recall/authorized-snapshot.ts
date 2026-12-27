import { agentDeckHits } from "./agent-deck-decisions";
import { knownQuestion } from "./nowledge-decisions";
import type { SourceRow, Query, Reader, Source } from "./decision-search";
import { clip } from "./decision-search";

export type Feed = Exclude<Source, "journal">;
export interface SnapshotInput {
    path: string;
    userId: string;
    load: () => Promise<string>;
}
function record(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
function shareableFlags(row: Record<string, unknown>) {
    return (
        (row.private === undefined || row.private === false) &&
        (row.excluded === undefined || row.excluded === false)
    );
}
function validDate(value: unknown): value is string {
    return (
        typeof value === "string" &&
        /^\d{4}-\d\d-\d\d$/.test(value) &&
        Number.isFinite(Date.parse(value)) &&
        new Date(value).toISOString().startsWith(value)
    );
}
function required(ok: unknown): asserts ok {
    if (!ok) throw Error("Unverified snapshot");
}
function stamp(value: unknown) {
    required(
        typeof value === "string" &&
            /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value) &&
            validDate(value.slice(0, 10)),
    );
    return Date.parse(value);
}

export function decodeSnapshot(
    raw: string,
    source: Feed,
    path: string,
    userId: string,
    query: Query,
    now = Date.now(),
): SourceRow[] {
    const doc: unknown = JSON.parse(raw);
    required(
        record(doc) &&
            shareableFlags(doc) &&
            doc.version === 1 &&
            doc.source === source &&
            doc.audience === userId &&
            doc.revoked === false,
    );
    const refreshed = stamp(doc.refreshedAt);
    const expires = stamp(doc.expiresAt);
    required(
        refreshed <= now &&
            now < expires &&
            now - refreshed < (source === "pending" ? 15 * 60000 : 86400000),
    );
    required(Array.isArray(doc.items) && doc.items.length <= 500);
    if (source === "agentDeck") required(agentDeckHits(doc.hitIds, doc.items));
    if (source === "nowledge") required(knownQuestion(doc.questions, query));
    const out: SourceRow[] = [];
    const ids = new Set<string>();
    for (const item of doc.items) {
        required(
            record(item) &&
                typeof item.id === "string" &&
                /^[a-z0-9_-]{1,64}$/i.test(item.id) &&
                !ids.has(item.id),
        );
        ids.add(item.id);
        if (
            !shareableFlags(item) ||
            item.approved !== true ||
            item.visibility !== "shared" ||
            item.revoked !== false ||
            item.state !== (source === "pending" ? "awaiting_decision" : "active")
        )
            continue;
        required(
            typeof item.project === "string" &&
                /^[^\s<>]{1,60}$/u.test(item.project) &&
                typeof item.excerpt === "string" &&
                !!clip(item.excerpt) &&
                validDate(item.date) &&
                item.date <= new Date(now).toISOString().slice(0, 10),
        );
        if (item.expiresAt !== undefined && !(stamp(item.expiresAt) > now)) continue;
        required(typeof item.ref === "string" && /^[a-z0-9_.:-]{1,70}$/i.test(item.ref));
        const locator = path + "#" + item.id + " · " + item.ref;
        const updated =
            source === "pending" || source === "reed"
                ? " · " + new Date(refreshed).toISOString()
                : "";
        out.push({
            source,
            id: locator + updated,
            ref: item.ref,
            project: item.project,
            date: item.date,
            excerpt: clip(item.excerpt),
        });
    }
    return out;
}
export function snapshotReader(source: Feed, input: SnapshotInput): Reader {
    return {
        source,
        read: async (query) =>
            decodeSnapshot(await input.load(), source, input.path, input.userId, query),
    };
}
