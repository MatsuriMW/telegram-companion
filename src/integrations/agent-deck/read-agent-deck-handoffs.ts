import type { App } from "obsidian";
import { allowedPath } from "../../platform/read-vault-source";
import { agentDeckPlugin } from "./agent-deck-plugin";
import {
    clipOneLine,
    extractFrontmatterFlags,
    isUserIgnored,
    listMarkdownFilesInDir,
    mergeExcluded,
    normalizeProjectLink,
    resolveAgentDeckDirs,
} from "./vault-privacy-filter";

export interface AgentDeckHandoff {
    path: string;
    project: string;
    date: string;
    constraints: string[];
    rejectedApproaches: string[];
    deliverables: string[];
    done: string[];
    next: string[];
}

function parseHandoffList(lines: string[], pattern: RegExp): string[] {
    const out: string[] = [];
    for (const line of lines) {
        const m = pattern.exec(line);
        if (m && m[1]?.trim()) out.push(clipOneLine(m[1], 160));
    }
    return out;
}

export async function readAgentDeckHandoffs(
    app: App,
    opts: { project: string; excluded?: string; limit?: number },
): Promise<AgentDeckHandoff[]> {
    const p = agentDeckPlugin(app);
    if (!p || !opts.project.trim()) return [];
    const unionExcluded = mergeExcluded(app, p, opts.excluded ?? "");
    const { handoffDir } = resolveAgentDeckDirs(app, p);
    const needle = opts.project.trim().toLowerCase();
    const out: AgentDeckHandoff[] = [];

    for (const file of listMarkdownFilesInDir(app, handoffDir)) {
        if (!allowedPath(file.path, unionExcluded) || isUserIgnored(app, file.path)) continue;
        if (file.stat && file.stat.size > 512 * 1024) continue;
        let content = "";
        try {
            content = await app.vault.cachedRead(file);
        } catch {
            continue;
        }
        const { isPrivate, isExcluded, meta } = extractFrontmatterFlags(content);
        if (isPrivate || isExcluded) continue;

        const body = content.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "");
        const haystack =
            `${file.basename}\n${meta.project ?? ""}\n${meta.task ?? ""}\n${meta.cwd ?? ""}\n${body.slice(0, 400)}`.toLowerCase();
        if (!haystack.includes(needle)) continue;

        const lines = body.split(/\r?\n/);
        out.push({
            path: file.path,
            project: normalizeProjectLink(meta.project ?? opts.project),
            date: String(meta.date ?? meta.updated ?? meta.created ?? "").slice(0, 10),
            constraints: parseHandoffList(
                lines,
                /^\s*(?:[-*+]|\d+[.)])\s+(?:(?:🚧|🔒)\s*)?(?:\*\*)?(?:硬约束|约束|Constraints?)(?:\*\*)?\s*[：:]\s*(.+)$/i,
            ),
            rejectedApproaches: parseHandoffList(
                lines,
                /^\s*(?:[-*+]|\d+[.)])\s+(?:🚫\s*)?(?:\*\*)?(?:已否定方案|已否定|Rejected(?:\s+Approaches?)?)(?:\*\*)?\s*[：:]\s*(.+)$/i,
            ),
            deliverables: parseHandoffList(
                lines,
                /^\s*(?:[-*+]|\d+[.)])\s+(?:📦\s*)?(?:\*\*)?(?:产物|Artifacts?|Deliverables?)(?:\*\*)?\s*[：:]\s*(.+)$/i,
            ),
            done: parseHandoffList(
                lines,
                /^\s*(?:[-*+]|\d+[.)])\s+(?:✅\s*)?(?:\*\*)?(?:已完成|Done)(?:\*\*)?\s*[：:]\s*(.+)$/i,
            ),
            next: parseHandoffList(
                lines,
                /^\s*(?:[-*+]|\d+[.)])\s+(?:⏭️?\s*)?(?:\*\*)?(?:待办|Next|Todo)(?:\*\*)?\s*[：:]\s*(.+)$/i,
            ),
        });
    }

    return out.sort((a, b) => b.date.localeCompare(a.date)).slice(0, opts.limit ?? 2);
}

/**
 * Extracts lines annotated with `<!-- ad-pin -->` from a daily note while ignoring fenced code blocks.
 */
export function extractPinnedConclusions(journalText: string, maxItems = 5): string[] {
    const out: string[] = [];
    let fence = "";
    for (const rawLine of journalText.split(/\r?\n/)) {
        const trimmed = rawLine.trim();
        if (fence) {
            if (trimmed.startsWith(fence) && /^(?:`+|~+)$/.test(trimmed)) fence = "";
            continue;
        }
        const candidate = trimmed.replace(/^[-*+]\s+/, "");
        const open = /^(?:`{3,}|~{3,})/.exec(candidate);
        if (open && (open[0].startsWith("~") || !candidate.slice(open[0].length).includes("`"))) {
            fence = open[0];
            continue;
        }
        if (!/<!--\s*ad-pin\b/i.test(rawLine)) continue;
        const cleaned = clipOneLine(rawLine.replace(/^\s*[-*+]\s+/, ""), 140);
        if (cleaned) out.push(cleaned);
        if (out.length >= maxItems) break;
    }
    return out;
}
