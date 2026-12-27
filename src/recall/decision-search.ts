import { tr } from "../localization/select-interface-language";

export type Source = "journal" | "agentDeck" | "nowledge" | "reed" | "pending";
export interface Evidence {
    source: Source;
    id: string;
    date: string;
    excerpt: string;
    project?: string;
}
export interface Query {
    project: string;
    terms: string[];
}
export type SourceRow = Evidence & { ref?: string };
export interface Reader {
    source: Source;
    read: (query: Query) => Promise<SourceRow[]>;
}
export interface Findings {
    hits: Evidence[];
    gaps: Source[];
}

/**
 * Supports explicit `@project keywords...` scoping as well as global keyword search (`keywords...`).
 */
export function queryOf(text: string): Query {
    const trimmed = text.trim();
    if (!trimmed) return { project: "", terms: [] };
    const mentioned = /^@([^\s]+)(?:\s+([\s\S]*))?$/.exec(trimmed);
    if (mentioned) {
        const project = mentioned[1].trim().toLowerCase();
        const terms = (mentioned[2] ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
        return { project, terms };
    }
    return {
        project: "",
        terms: trimmed.toLowerCase().split(/\s+/).filter(Boolean),
    };
}

export function clip(text: string, length = 240) {
    return Array.from(text.replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]+/gu, " ").trim())
        .slice(0, length)
        .join("");
}

export async function bounded<T>(task: Promise<T>, ms: number) {
    let alarm: number | undefined;
    try {
        return await Promise.race([
            task,
            new Promise<never>((_, reject) => {
                alarm = window.setTimeout(() => reject(Error("Source timeout")), ms);
            }),
        ]);
    } finally {
        window.clearTimeout(alarm);
    }
}

export function normalizeProjectKey(name: string): string {
    return name
        .trim()
        .toLowerCase()
        .replace(/^@/, "")
        .replace(/[\s_-]+/g, "");
}

function sourceLabel(source: Source): string {
    switch (source) {
        case "journal":
            return tr("日记", "Journal");
        case "agentDeck":
            return "Agent Deck";
        case "nowledge":
            return "Nowledge";
        case "reed":
            return "Reed";
        case "pending":
            return tr("待决策", "Pending");
    }
}

function displayEvidenceId(h: Evidence): string {
    if (h.source === "agentDeck") {
        const match = /^(?:.*\/)?([^/#]+)\.md#.+$/.exec(h.id);
        if (match?.[1]) return match[1];
    }
    return h.id;
}

export async function decisionSearch(
    query: Query,
    readers: Reader[],
    timeout = 4000,
): Promise<Findings> {
    const hits: Evidence[] = [];
    const gaps: Source[] = [];
    const seen = new Set<string>();
    const targetProject = query.project ? normalizeProjectKey(query.project) : "";
    for (const { source, read } of readers) {
        if (hits.length >= 5 || (source === "nowledge" && hits.length)) continue;
        try {
            const rows = await bounded(read(query), timeout);
            let count = 0;
            for (const row of rows.slice().sort((a, b) => b.date.localeCompare(a.date))) {
                const ref = row.ref ?? row.id;
                if (row.source !== source || !row.id || seen.has(ref)) continue;
                if (targetProject && normalizeProjectKey(row.project ?? "") !== targetProject)
                    continue;
                const excerpt = clip(row.excerpt);
                if (!excerpt) continue;
                const hay = `${row.project ?? ""} ${excerpt}`.toLowerCase();
                if (!query.terms.every((t) => hay.includes(t))) continue;
                seen.add(ref);
                hits.push({
                    source,
                    id: row.id,
                    date: row.date,
                    excerpt,
                    ...(row.project ? { project: row.project } : {}),
                });
                if (++count === 3 || hits.length === 5) break;
            }
        } catch {
            gaps.push(source);
        }
    }
    return { hits, gaps };
}

export function showFindings({ hits, gaps }: Findings) {
    const lines = hits.map(
        (h, i) =>
            `[${i + 1}] ${h.date} · ${sourceLabel(h.source)} · ${displayEvidenceId(h)}\n${h.excerpt}`,
    );
    if (!hits.length) lines.push(tr("没有找到可验证的记录。", "No verified matches."));
    if (gaps.length)
        lines.push(
            tr("来源不可用或未授权", "Unavailable or unauthorized") +
                " · " +
                gaps.map(sourceLabel).join(", "),
        );
    return lines.join("\n\n");
}
