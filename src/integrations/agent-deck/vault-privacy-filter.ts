import type { App, TFile } from "obsidian";
import type { AgentDeckPlugin } from "./agent-deck-plugin";

const DEFAULT_MEMORY_DIR = "Agent Deck/记忆";
const DEFAULT_SHARED_DIR = "Agent Deck/共享记忆";
const DEFAULT_HANDOFF_DIR = "Agent Deck/流转/交接";

function vaultBasePath(app: App): string {
    const adapter = app.vault.adapter as typeof app.vault.adapter & { getBasePath?: () => string };
    const raw = adapter?.getBasePath?.();
    return typeof raw === "string" ? raw.trim() : "";
}

function toVaultRelativePath(raw: string, basePath: string): string {
    const normRaw = raw.replace(/\\/g, "/").replace(/\/+$/, "");
    if (!normRaw) return "";
    const normBase = basePath.replace(/\\/g, "/").replace(/\/+$/, "");
    if (normBase) {
        if (normRaw === normBase) return "";
        if (normRaw.startsWith(normBase + "/")) {
            return normRaw.slice(normBase.length + 1).replace(/^\/+|\/+$/g, "");
        }
        // Reject absolute paths outside the vault root.
        if (/^(?:\/|[A-Za-z]:\/)/.test(normRaw)) return "";
    }
    if (/(?:^|\/)\.\.(?:\/|$)/.test(normRaw)) return "";
    return normRaw.replace(/^\/+|\/+$/g, "");
}

function pushStringDirs(target: string[], value: unknown): void {
    if (!Array.isArray(value)) return;
    for (const dir of value) {
        if (typeof dir === "string" && dir.trim()) target.push(dir.trim());
    }
}

export function mergeExcluded(
    app: App,
    plugin: AgentDeckPlugin | null,
    extraExcluded: string,
): string {
    const parts: string[] = [];
    if (extraExcluded.trim()) parts.push(extraExcluded);
    try {
        const vaultPath = vaultBasePath(app);
        const cc = plugin?.api?.contextCore;
        if (vaultPath && cc?.excludedDirsOf) {
            pushStringDirs(parts, cc.excludedDirsOf(vaultPath, { configDir: app.vault.configDir }));
        }
    } catch {
        /* ignore config read errors and keep explicit exclusions */
    }
    const rawSettings = plugin?.settings;
    pushStringDirs(parts, rawSettings?.excludedDirs);
    const delegateCfg = rawSettings?.delegate;
    if (delegateCfg && typeof delegateCfg === "object" && !Array.isArray(delegateCfg)) {
        pushStringDirs(parts, (delegateCfg as { excludedDirs?: unknown }).excludedDirs);
    }
    return [...new Set(parts)].join(", ");
}

export function isUserIgnored(app: App, path: string): boolean {
    const cache = app.metadataCache as typeof app.metadataCache & {
        isUserIgnored?: (p: string) => boolean;
    };
    return cache.isUserIgnored?.(path) === true;
}

export function extractFrontmatterFlags(content: string): {
    isPrivate: boolean;
    isExcluded: boolean;
    meta: Record<string, string>;
} {
    const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(content);
    if (!match) return { isPrivate: false, isExcluded: false, meta: {} };
    const meta: Record<string, string> = {};
    for (const line of match[1].split(/\r?\n/)) {
        const kv = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
        if (!kv) continue;
        meta[kv[1].toLowerCase()] = kv[2].trim().replace(/^["']|["']$/g, "");
    }
    const isPrivate = /^(?:true|yes|1)$/i.test(meta.private ?? "");
    const isExcluded = /^(?:true|yes|1)$/i.test(meta.excluded ?? "");
    return { isPrivate, isExcluded, meta };
}

export function resolveAgentDeckDirs(
    app: App,
    plugin: AgentDeckPlugin | null,
): {
    memoryDir: string;
    sharedDir: string;
    handoffDir: string;
} {
    const dataDirRaw =
        typeof plugin?.settings?.dataDir === "string" && plugin.settings.dataDir.trim()
            ? plugin.settings.dataDir.trim().replace(/\\/g, "/").replace(/\/+$/, "")
            : "Agent Deck";
    let memoryDir = dataDirRaw === "Agent Deck" ? DEFAULT_MEMORY_DIR : `${dataDirRaw}/记忆`;
    let sharedDir = dataDirRaw === "Agent Deck" ? DEFAULT_SHARED_DIR : `${dataDirRaw}/共享记忆`;
    const handoffDir =
        dataDirRaw === "Agent Deck" ? DEFAULT_HANDOFF_DIR : `${dataDirRaw}/流转/交接`;
    const vaultPath = vaultBasePath(app);
    const cc = plugin?.api?.contextCore;
    const opts = { configDir: app.vault.configDir };
    if (vaultPath && cc) {
        try {
            if (cc.memoryDirOf) {
                const rel = toVaultRelativePath(cc.memoryDirOf(vaultPath, opts), vaultPath);
                if (rel) memoryDir = rel;
            }
        } catch {
            /* fallback to default path */
        }
        try {
            if (cc.sharedMemoryDirOf) {
                const rel = toVaultRelativePath(cc.sharedMemoryDirOf(vaultPath, opts), vaultPath);
                if (rel) sharedDir = rel;
            } else if (cc.readPluginConfig) {
                const cfg = cc.readPluginConfig(vaultPath, opts);
                const dream = cfg?.dream;
                const share =
                    dream && typeof dream === "object"
                        ? (dream as { share?: unknown }).share
                        : undefined;
                const dirRaw =
                    share && typeof share === "object"
                        ? (share as { dir?: unknown }).dir
                        : undefined;
                if (typeof dirRaw === "string" && dirRaw.trim()) {
                    const rel = toVaultRelativePath(dirRaw.trim(), vaultPath);
                    if (rel) sharedDir = rel;
                }
            }
        } catch {
            /* fallback to default path */
        }
    }
    return { memoryDir, sharedDir, handoffDir };
}

export function listMarkdownFilesInDir(app: App, dir: string): TFile[] {
    const norm = dir.replace(/\\/g, "/").replace(/\/+$/, "");
    const prefix = norm + "/";
    const all =
        typeof app.vault.getMarkdownFiles === "function" ? app.vault.getMarkdownFiles() : [];
    return all.filter((f) => f.path.startsWith(prefix) && f.extension === "md");
}

export function clipOneLine(text: string, max = 140): string {
    const clean = text
        .replace(/<!--[\s\S]*?-->/g, "")
        .replace(/\s+/g, " ")
        .trim();
    return Array.from(clean).slice(0, max).join("");
}

export function normalizeProjectLink(raw: string): string {
    return raw.replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, "$1").trim();
}
