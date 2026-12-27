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

export function editNoteBody(original: string, edit: (body: string) => string): string {
    const body = requireNoteBody(original);
    const header = original.slice(0, original.length - body.length);
    const lf = body.replace(/\r\n/g, "\n");
    const result = edit(lf);
    if (result === lf) return original;
    const eol = original.includes("\r\n") ? "\r\n" : "\n";
    const gap = header.trim() && !header.endsWith("\n") ? eol : "";
    return header + gap + result.replace(/\r?\n/g, eol);
}
