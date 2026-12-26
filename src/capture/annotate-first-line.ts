const ITEM_HEAD = String.raw`(?:[-*+]|\d+[.)])\s+`;

/**
 * Notes when a message arrived on its first line ("- **14:05** text"), so the note keeps
 * the time of capture. A line that already starts with a time, a separator and a code
 * block are left alone.
 */
export function stampFirstLine(content: string, hm: string): string {
    const lines = content.split("\n");
    const at = lines.findIndex((l) => l.trim() !== "");
    if (at < 0 || /^\s/.test(lines[at])) return content;
    const m = lines[at].match(new RegExp(`^(${ITEM_HEAD})?(.*)$`));
    if (!m || /^(?:\*\*\d{1,2}[:：]\d{2}\*\*|\d{1,2}[:：]\d{2}(?!\d)|-{3,}\s*$|```|~~~)/.test(m[2]))
        return content;
    lines[at] = `${m[1] ?? ""}**${hm}** ${m[2]}`;
    return lines.join("\n");
}

/** Marks a forwarded message as someone else's words: the tag goes at the end of its first line. */
export function tagFirstLine(content: string, tag: string): string {
    const lines = content.split("\n");
    const at = lines.findIndex((l) => l.trim() !== "");
    if (
        at < 0 ||
        /^\s/.test(lines[at]) ||
        /^(?:```|~~~)/.test(lines[at].replace(new RegExp(`^${ITEM_HEAD}`), ""))
    )
        return content;
    if (lines[at].split(/\s+/).includes(tag)) return content;
    lines[at] = `${lines[at].replace(/\s+$/, "")} ${tag}`;
    return lines.join("\n");
}
