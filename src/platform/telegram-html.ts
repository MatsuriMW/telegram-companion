export function esc(s: unknown): string {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

const ALLOWED_TAGS = new Set([
    "b",
    "strong",
    "i",
    "em",
    "u",
    "s",
    "code",
    "pre",
    "a",
    "blockquote",
]);
const RAW_TEXT_TAGS = new Set(["code", "pre"]);
const TAG_RE = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)(\s[^<>]*)?>/g;
const BARE_AMP_RE = /&(?!(?:amp|lt|gt|quot|#\d+|#x[0-9a-fA-F]+);)/g;
const HREF_RE = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i;
const ENTITY_RE = /&(amp|lt|gt|quot|#\d+|#x[0-9a-fA-F]+);/g;

function escapeText(text: string): string {
    return text.replace(BARE_AMP_RE, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function escapeAttr(url: string): string {
    return url
        .replace(BARE_AMP_RE, "&amp;")
        .replace(/"/g, "&quot;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
}

function decodeBasicEntities(text: string): string {
    return text.replace(ENTITY_RE, (full, entity: string) => {
        if (entity === "amp") return "&";
        if (entity === "lt") return "<";
        if (entity === "gt") return ">";
        if (entity === "quot") return '"';
        if (entity.startsWith("#x") || entity.startsWith("#X")) {
            const cp = Number.parseInt(entity.slice(2), 16);
            return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
        }
        if (entity.startsWith("#")) {
            const cp = Number.parseInt(entity.slice(1), 10);
            return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
        }
        return full;
    });
}

function safeHref(attrs: string | undefined): string | null {
    if (!attrs) return null;
    const match = HREF_RE.exec(attrs);
    if (!match) return null;
    const raw = decodeBasicEntities(match[1] ?? match[2] ?? "").trim();
    if (!/^https?:\/\/\S+$/i.test(raw)) return null;
    return escapeAttr(raw);
}

function formatPlainText(text: string, allowMarkdownBold: boolean): string {
    const escaped = escapeText(text);
    return allowMarkdownBold ? escaped.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>") : escaped;
}

/**
 * Normalizes LLM / caller output into valid Telegram HTML:
 * strips outer code fences, converts `<br>` and `**bold**` (outside code/pre),
 * preserves whitelisted tags (`a` only for http/https), escapes stray `<`/`>`/`&`,
 * and balances open/closing tags via a stack.
 */
export function sanitizeTelegramHtml(raw: string): string {
    const prepared = raw
        .replace(/^```\w*\n?|```$/g, "")
        .replace(/<br\s*\/?>/gi, "\n")
        .trim();

    const stack: string[] = [];
    const out: string[] = [];
    let cursor = 0;
    let inUnsafeLink = 0;
    TAG_RE.lastIndex = 0;

    for (let match = TAG_RE.exec(prepared); match !== null; match = TAG_RE.exec(prepared)) {
        if (match.index > cursor) {
            const segment = prepared.slice(cursor, match.index);
            const inCode = stack.some((t) => RAW_TEXT_TAGS.has(t));
            out.push(formatPlainText(segment, !inCode));
        }
        cursor = TAG_RE.lastIndex;

        const isClose = match[1] === "/";
        const tag = match[2].toLowerCase();
        const attrs = match[3];

        if (!ALLOWED_TAGS.has(tag)) {
            out.push(escapeText(match[0]));
            continue;
        }

        if (!isClose) {
            if (tag === "a") {
                const href = safeHref(attrs);
                if (!href) {
                    inUnsafeLink++;
                    continue;
                }
                stack.push(tag);
                out.push(`<a href="${href}">`);
            } else {
                stack.push(tag);
                out.push(`<${tag}>`);
            }
            continue;
        }

        if (tag === "a" && inUnsafeLink > 0 && !stack.includes("a")) {
            inUnsafeLink--;
            continue;
        }
        const idx = stack.lastIndexOf(tag);
        if (idx === -1) {
            if (tag === "a" && inUnsafeLink > 0) inUnsafeLink--;
            continue;
        }
        while (stack.length > idx) {
            const open = stack.pop()!;
            out.push(`</${open}>`);
        }
    }

    if (cursor < prepared.length) {
        const inCode = stack.some((t) => RAW_TEXT_TAGS.has(t));
        out.push(formatPlainText(prepared.slice(cursor), !inCode));
    }

    while (stack.length > 0) {
        out.push(`</${stack.pop()!}>`);
    }

    return out.join("").trim();
}

export function tgHtml(s: string): string {
    return sanitizeTelegramHtml(s);
}

export function stripTelegramHtml(html: string): string {
    return decodeBasicEntities(html.replace(/<[^>]+>/g, ""));
}

interface HtmlToken {
    kind: "text" | "open" | "close";
    raw: string;
    tag?: string;
}

function tokenizeHtml(html: string): HtmlToken[] {
    const tokens: HtmlToken[] = [];
    let cursor = 0;
    TAG_RE.lastIndex = 0;
    for (let match = TAG_RE.exec(html); match !== null; match = TAG_RE.exec(html)) {
        if (match.index > cursor) {
            tokens.push({ kind: "text", raw: html.slice(cursor, match.index) });
        }
        const tag = match[2].toLowerCase();
        tokens.push({
            kind: match[1] === "/" ? "close" : "open",
            raw: match[0],
            tag,
        });
        cursor = TAG_RE.lastIndex;
    }
    if (cursor < html.length) tokens.push({ kind: "text", raw: html.slice(cursor) });
    return tokens;
}

function closingSuffix(stack: { tag: string; open: string }[]): string {
    let suffix = "";
    for (let i = stack.length - 1; i >= 0; i--) suffix += `</${stack[i].tag}>`;
    return suffix;
}

function chooseTextCut(text: string, maxLen: number): number {
    if (maxLen <= 0) return 0;
    if (text.length <= maxLen) return text.length;
    const slice = text.slice(0, maxLen);
    const para = slice.lastIndexOf("\n\n");
    if (para > 0) return para + 2;
    const line = slice.lastIndexOf("\n");
    if (line > 0) return line + 1;
    const space = slice.lastIndexOf(" ");
    if (space > 0) return space + 1;

    // Avoid splitting an HTML entity or a UTF-16 surrogate pair.
    let cut = maxLen;
    const lastAmp = slice.lastIndexOf("&");
    if (lastAmp >= 0 && lastAmp > maxLen - 12 && !slice.slice(lastAmp).includes(";")) {
        if (lastAmp > 0) cut = lastAmp;
    }
    if (cut > 0 && cut < text.length) {
        const prev = text.charCodeAt(cut - 1);
        if (prev >= 0xd800 && prev <= 0xdbff) {
            cut = cut > 1 ? cut - 1 : Math.min(text.length, 2);
        }
    }
    return cut;
}

/**
 * Splits sanitized Telegram HTML into chunks of at most `limit` UTF-16 code units
 * (preferring paragraph, line, then space boundaries) while closing and reopening
 * active tags across chunk boundaries.
 */
export function splitTelegramHtml(html: string, limit = 4000): string[] {
    if (limit <= 0) throw new RangeError("limit must be positive");
    if (html.length <= limit) return [html];

    const tokens = tokenizeHtml(html);
    const chunks: string[] = [];
    const stack: { tag: string; open: string }[] = [];
    let current = "";
    let hasPayload = false;

    const flush = () => {
        if (!hasPayload && !current) return;
        const suffix = closingSuffix(stack);
        chunks.push(current + suffix);
        current = stack.map((item) => item.open).join("");
        hasPayload = false;
    };

    for (const token of tokens) {
        if (token.kind === "open" && token.tag) {
            const closeLen = closingSuffix(stack).length + `</${token.tag}>`.length;
            if (hasPayload && current.length + token.raw.length + closeLen > limit) {
                flush();
            }
            stack.push({ tag: token.tag, open: token.raw });
            current += token.raw;
            continue;
        }
        if (token.kind === "close" && token.tag) {
            const idx = stack.map((s) => s.tag).lastIndexOf(token.tag);
            current += token.raw;
            if (idx !== -1) stack.splice(idx);
            continue;
        }

        let remaining = token.raw;
        while (remaining.length > 0) {
            const closeLen = closingSuffix(stack).length;
            const available = limit - current.length - closeLen;
            if (remaining.length <= available) {
                current += remaining;
                hasPayload = true;
                remaining = "";
                break;
            }
            if (available <= 0) {
                if (hasPayload) {
                    flush();
                    continue;
                }
                // Pathological case where wrapper tags exceed limit; take at least one code point.
                const cpLen =
                    remaining.charCodeAt(0) >= 0xd800 &&
                    remaining.charCodeAt(0) <= 0xdbff &&
                    remaining.length > 1
                        ? 2
                        : 1;
                current += remaining.slice(0, cpLen);
                remaining = remaining.slice(cpLen);
                hasPayload = true;
                flush();
                continue;
            }
            let cut = chooseTextCut(remaining, available);
            if (cut <= 0) {
                if (hasPayload) {
                    flush();
                    continue;
                }
                cut =
                    remaining.charCodeAt(0) >= 0xd800 &&
                    remaining.charCodeAt(0) <= 0xdbff &&
                    remaining.length > 1
                        ? 2
                        : 1;
            }
            current += remaining.slice(0, cut);
            remaining = remaining.slice(cut);
            hasPayload = true;
            if (remaining.length > 0) flush();
        }
    }

    if (hasPayload || current) {
        chunks.push(current + closingSuffix(stack));
    }
    return chunks.length > 0 ? chunks : [""];
}

export function splitPlainText(text: string, limit = 4000): string[] {
    if (limit <= 0) throw new RangeError("limit must be positive");
    if (text.length <= limit) return [text];
    const chunks: string[] = [];
    let remaining = text;
    while (remaining.length > limit) {
        const cut = chooseTextCut(remaining, limit);
        const step = cut > 0 ? cut : Math.min(remaining.length, 2);
        chunks.push(remaining.slice(0, step));
        remaining = remaining.slice(step);
    }
    if (remaining) chunks.push(remaining);
    return chunks;
}
