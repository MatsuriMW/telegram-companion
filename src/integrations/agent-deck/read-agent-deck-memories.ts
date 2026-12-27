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

export type AgentDeckScope = "all" | "shared";

export interface AgentDeckMemoryHit {
    id: string;
    path: string;
    title: string;
    text: string;
    kind: string;
    project: string;
    date: string;
    source: string;
    verified: boolean;
    shared: boolean;
}

export interface AgentDeckMemoryReadResult {
    hits: AgentDeckMemoryHit[];
    proposedCount: number;
    staticHighlights: AgentDeckMemoryHit[];
}

const INACTIVE_STATUSES = new Set([
    "proposed",
    "archived",
    "superseded",
    "rejected",
    "deleted",
    "expired",
]);

export async function readAgentDeckMemories(
    app: App,
    opts?: {
        scope?: AgentDeckScope;
        excluded?: string;
        project?: string;
        terms?: string[];
        limit?: number;
    },
): Promise<AgentDeckMemoryReadResult> {
    const p = agentDeckPlugin(app);
    if (!p) return { hits: [], proposedCount: 0, staticHighlights: [] };

    const scope: AgentDeckScope = opts?.scope === "shared" ? "shared" : "all";
    const unionExcluded = mergeExcluded(app, p, opts?.excluded ?? "");
    const { memoryDir, sharedDir } = resolveAgentDeckDirs(app, p);
    const dirs = scope === "shared" ? [sharedDir] : [memoryDir, sharedDir];
    const parser = p.api?.contextCore?.parseMemoryFile;
    const projectFilter = (opts?.project ?? "").trim().toLowerCase();
    const terms = (opts?.terms ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean);
    const limit = opts?.limit ?? 10;

    const seenPaths = new Set<string>();
    const active: Array<AgentDeckMemoryHit & { searchHay: string }> = [];
    let proposedCount = 0;

    for (const dir of dirs) {
        const isShared = dir === sharedDir;
        for (const file of listMarkdownFilesInDir(app, dir)) {
            if (seenPaths.has(file.path)) continue;
            seenPaths.add(file.path);
            if (!allowedPath(file.path, unionExcluded) || isUserIgnored(app, file.path)) continue;
            if (file.stat && file.stat.size > 512 * 1024) continue;
            const name = file.basename.toLowerCase();
            if (name === "索引" || name === "index" || name === "log" || name.startsWith("_"))
                continue;

            let content = "";
            try {
                content = await app.vault.cachedRead(file);
            } catch {
                continue;
            }
            const { isPrivate, isExcluded, meta } = extractFrontmatterFlags(content);
            if (isPrivate || isExcluded) continue;

            const parsed = parser ? parser(content) : null;
            if (parsed?.private === true || parsed?.excluded === true) continue;

            const status = String(
                parsed?.status ?? parsed?.state ?? meta.status ?? meta.state ?? "active",
            )
                .trim()
                .toLowerCase();
            if (status === "proposed") {
                proposedCount++;
                continue;
            }
            if (INACTIVE_STATUSES.has(status)) continue;

            const bodyAfterFm = content.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "");
            const bodyLines = bodyAfterFm
                .split(/\r?\n/)
                .map((l) => l.trim())
                .filter((l) => l && !l.startsWith("## ") && !/^\[\^[^\]]+\]:/.test(l));
            const firstLine = bodyLines[0] ?? "";
            const text = clipOneLine(String(parsed?.text ?? firstLine), 220);
            if (!text) continue;

            const id = String(parsed?.id ?? meta.id ?? file.basename).trim();
            const title = String(parsed?.title ?? meta.title ?? file.basename).trim();
            const kind = String(parsed?.kind ?? meta.kind ?? "fact")
                .trim()
                .toLowerCase();
            const project = normalizeProjectLink(
                String(parsed?.project ?? parsed?.projectLink ?? meta.project ?? ""),
            );
            const date = String(
                parsed?.date ?? meta.date ?? meta.updated ?? meta.created ?? "",
            ).slice(0, 10);
            const source = String(parsed?.source ?? meta.source ?? file.path).trim();
            const verified = Boolean(
                parsed?.verified === true ||
                (Array.isArray(parsed?.verified) && parsed.verified.length > 0) ||
                /^(?:true|yes|1)$/i.test(meta.verified ?? ""),
            );
            const description =
                typeof parsed?.description === "string"
                    ? parsed.description
                    : (meta.description ?? "");
            const tags = Array.isArray(parsed?.tags) ? parsed.tags.join(" ") : (meta.tags ?? "");
            const concepts = Array.isArray(parsed?.concepts)
                ? parsed.concepts.join(" ")
                : (meta.concepts ?? "");
            const searchHay = [
                title,
                text,
                description,
                project,
                kind,
                tags,
                concepts,
                bodyLines.slice(0, 3).join(" "),
            ]
                .join("\n")
                .toLowerCase();

            active.push({
                id,
                path: file.path,
                title,
                text,
                kind,
                project,
                date,
                source,
                verified,
                shared: isShared,
                searchHay,
            });
        }
    }

    active.sort((a, b) => {
        if (a.verified !== b.verified) return a.verified ? -1 : 1;
        return b.date.localeCompare(a.date);
    });

    const stripSearchHay = ({
        searchHay: _hay,
        ...hit
    }: AgentDeckMemoryHit & { searchHay: string }) => hit;

    const staticHighlights = active
        .filter((m) => m.kind === "preference" || m.kind === "pattern" || m.verified)
        .slice(0, 3)
        .map(stripSearchHay);

    const matched = active
        .filter((m) => {
            if (
                projectFilter &&
                !m.project.toLowerCase().includes(projectFilter) &&
                !m.title.toLowerCase().includes(projectFilter)
            )
                return false;
            if (!terms.length) return true;
            return terms.every((t) => m.searchHay.includes(t));
        })
        .map(stripSearchHay);

    return {
        hits: matched.slice(0, limit),
        proposedCount,
        staticHighlights,
    };
}
