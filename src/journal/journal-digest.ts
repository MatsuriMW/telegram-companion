import { proseIndices } from "./markdown-lines";
import { modelNoteBody } from "./markdown-frontmatter";
const TASK_RE = /^\s*-\s+(?:TODO|DOING|DONE|FAILED|CANCELED|WAITING|LATER|NOW|PAUSED|\[.\])\s/;

export function* journalLines(text: string) {
    const lines = modelNoteBody(text).split(/\r?\n/);
    for (const i of proseIndices(lines)) {
        const line = lines[i];
        const trimmed = line.trim();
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
