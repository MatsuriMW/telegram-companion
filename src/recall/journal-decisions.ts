import { parseYaml } from "obsidian";
import { bodyOffset } from "../journal/markdown-frontmatter";
import { proseIndices } from "../journal/markdown-lines";
import type { Evidence } from "./decision-search";

function allowedHeader(header: string) {
    if (!header.trim()) return true;
    try {
        const meta: unknown = parseYaml(header.trim().slice(3, -3));
        if (!meta || typeof meta !== "object" || Array.isArray(meta)) return false;
        for (const [key, value] of Object.entries(meta)) {
            if (
                /^(?:private|excluded?|hidden|generated|ai[-_]generated|私有|排除)$/i.test(key) &&
                value !== false
            )
                return false;
            if (/^visibility$/i.test(key) && value !== "public" && value !== "shared") return false;
            if (
                /^tags?$/i.test(key) &&
                /private|exclude|hidden|generated|私有|排除/i.test(JSON.stringify(value))
            )
                return false;
        }
        return true;
    } catch {
        return false;
    }
}

// Only explicit, top-level human entries are eligible. Never flatten an outline or reuse the chat digest.
export function journalDecisions(
    text: string,
    path: string,
    date: string,
    forwardTag: string,
): Evidence[] {
    const offset = bodyOffset(text);
    if (offset === null || !allowedHeader(text.slice(0, offset))) return [];
    const start = text.slice(0, offset).split("\n").length;
    const lines = text.slice(offset).split(/\r?\n/);
    const out: Evidence[] = [];
    let generated = 0;
    let comment = false;
    let hidden = false;
    for (const i of proseIndices(lines)) {
        const line = lines[i];
        if (line.includes("%%")) {
            if (line.split("%%").length % 2 === 0) hidden = !hidden;
            continue;
        }
        if (hidden) continue;
        if (/<!--.*(?:start|begin)\s*-->/i.test(line)) {
            generated++;
            continue;
        }
        if (/<!--.*end\s*-->/i.test(line)) {
            generated = Math.max(0, generated - 1);
            continue;
        }
        if (generated) continue;
        if (comment || line.includes("<!--")) {
            comment =
                line.lastIndexOf("<!--") > line.lastIndexOf("-->") ||
                (comment && !line.includes("-->"));
            continue;
        }
        if (
            /#(?:private|exclude|hidden|generated|forwarded|转发|私有|排除)\b|#(?:转发|私有|排除)|!\[\[/i.test(
                line,
            ) ||
            (forwardTag.trim() && line.includes(forwardTag.trim()))
        )
            continue;
        const match =
            /^(?:[-*+] +)?(?:\*\*\d\d:\d\d\*\* +)?#(?:决策|decision)\s+(?:\d\d:\d\d\s+)?(\S+)(?:\s+(.+))?$/i.exec(
                line,
            );
        if (!match) continue;
        const project = match[1].split(/[:：，,]/)[0];
        const excerpt = [match[1], match[2]].filter(Boolean).join(" ");
        if (!project || excerpt === project) continue;
        out.push({ source: "journal", id: path + "#L" + (start + i), project, date, excerpt });
    }
    return out;
}
