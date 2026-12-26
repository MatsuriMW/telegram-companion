import { modelNoteBody } from "./markdown-frontmatter";
const TASK_RE = /^\s*-\s+(?:TODO|DOING|DONE|FAILED|CANCELED|WAITING|LATER|NOW|PAUSED|\[.\])\s/;

export function* journalLines(text: string) {
    let fence = "";
    for (const line of modelNoteBody(text).split(/\r?\n/)) {
        const trimmed = line.trim();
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
        if (!trimmed || /^(?:---|<!--\s*agent-deck:(?:section|layout):.*?-->)$/.test(trimmed))
            continue;
        yield line;
    }
}

export function digestJournal(text: string, maxLines: number): string {
    const out: string[] = [];
    for (const line of journalLines(text)) {
        if (out.length >= maxLines) break;
        if (/!\[\[|^\s*\^/.test(line)) continue;
        if (!TASK_RE.test(line) && /^\s/.test(line)) continue;
        out.push(line.length > 140 ? line.slice(0, 140) + "…" : line);
    }
    return out.join("\n");
}
