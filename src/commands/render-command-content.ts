import type { moment } from "obsidian";

type Moment = ReturnType<typeof moment>;
export const TEXT_SLOT = /\{\{\s*text\s*\}\}/g;
/**
 * The line a "save to a note" command writes: the format with {{text}}, {{time}} and
 * {{date}} filled in. When the format is a list item, later lines of the text are
 * indented under it. A format without {{text}} gets the text at the end.
 */
export function noteLine(format: string, text: string, at: Moment) {
    let f = format.trim() || "- {{text}}";
    if (!/\{\{\s*text\s*\}\}/.test(f)) f += " {{text}}";
    const body = /^(?:[-*+]|\d+[.)])\s/.test(f) ? text.replace(/\n/g, "\n\t") : text;
    let hasTime = false;
    const content = f
        .replace(/\{\{\s*time\s*\}\}/g, () => {
            hasTime = true;
            return at.format("HH:mm");
        })
        .replace(/\{\{\s*date\s*\}\}/g, at.format("YYYY-MM-DD"))
        .replace(TEXT_SLOT, () => body);
    return { content, hasTime };
}

/** What an "ask" command sends the model: the prompt with {{text}} filled in, or the text after it. */
export function askText(prompt: string, text: string): string {
    if (/\{\{\s*text\s*\}\}/.test(prompt)) return prompt.replace(TEXT_SLOT, () => text).trim();
    return `${prompt.trim()}${text ? `\n\n${text}` : ""}`.trim();
}
