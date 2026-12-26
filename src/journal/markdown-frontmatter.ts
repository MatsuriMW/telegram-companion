/** Offsets refer to the original string, including the BOM and original line endings. */
export function bodyOffset(text: string): number | null {
    const start = text.startsWith("\uFEFF") ? 1 : 0;
    const delimiter = /^---[ \t]*(?:\r?\n|$)/gm;
    // A BOM sits before the first delimiter, so ^ would miss it.
    const first = /^---[ \t]*(?:\r?\n|$)/.exec(text.slice(start));
    if (!first) return start;
    delimiter.lastIndex = start + first[0].length;
    return delimiter.test(text) ? delimiter.lastIndex : null;
}

export function requireNoteBody(text: string): string {
    const offset = bodyOffset(text);
    if (offset === null) throw new Error("Unclosed YAML frontmatter");
    return text.slice(offset);
}

export function modelNoteBody(text: string): string {
    const offset = bodyOffset(text);
    if (offset !== null) return text.slice(offset);
    console.warn("[telegram-companion] Skipped a note with unclosed YAML frontmatter");
    return "";
}
