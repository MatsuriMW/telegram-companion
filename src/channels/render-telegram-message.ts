import type { RichBlock } from "./channel-contract";
import { esc, sanitizeTelegramHtml } from "../platform/telegram-html";

const INLINE_CODE_SPLIT_RE = /(`[^`\n]+`)/g;

/**
 * Converts a restricted, platform-neutral Markdown subset (`**bold**`, `*italic*`, `` `code` ``)
 * into sanitized Telegram HTML while preserving existing safe inline tags if present.
 */
export function markdownToTelegramHtml(raw: string): string {
    const text = raw.replace(/\r\n/g, "\n").trim();
    if (!text) return "";
    const parts = text.split(INLINE_CODE_SPLIT_RE);
    const out = parts.map((part) => {
        if (part.startsWith("`") && part.endsWith("`") && part.length >= 2) {
            return `<code>${esc(part.slice(1, -1))}</code>`;
        }
        return part
            .replace(/\*\*([^*\n]+?)\*\*/g, "<b>$1</b>")
            .replace(/(^|[\s(（])\*([^*\n]+?)\*(?=[\s.,!?;:)。，！？；：)）]|$)/g, "$1<i>$2</i>");
    });
    return sanitizeTelegramHtml(out.join(""));
}

export function renderTelegramBlock(block: RichBlock): string {
    switch (block.kind) {
        case "heading": {
            const prefix = block.icon ? `${esc(block.icon)} ` : "";
            return `${prefix}<b>${esc(block.text)}</b>`;
        }
        case "paragraph":
            return markdownToTelegramHtml(block.text);
        case "list": {
            const head = block.title ? `<b>${esc(block.title)}</b>\n` : "";
            return head + block.items.map((item) => markdownToTelegramHtml(item)).join("\n");
        }
        case "divider":
            return "━━━━━━━━━━━━━━━";
        case "footnote":
            return `<i>${markdownToTelegramHtml(block.text)}</i>`;
    }
}

export function renderTelegramMessage(blocks: readonly RichBlock[]): string {
    const parts: string[] = [];
    for (const block of blocks) {
        const rendered = renderTelegramBlock(block);
        if (rendered) parts.push(rendered);
    }
    return sanitizeTelegramHtml(parts.join("\n\n"));
}
