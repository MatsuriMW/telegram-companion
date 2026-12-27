export function* proseIndices(lines: string[]) {
    let fence = "";
    for (const [index, line] of lines.entries()) {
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
        yield index;
    }
}
