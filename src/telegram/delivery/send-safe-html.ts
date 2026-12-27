import type { Bot, Context } from "grammy";
import {
    sanitizeTelegramHtml,
    splitPlainText,
    splitTelegramHtml,
    stripTelegramHtml,
} from "../../platform/telegram-html";

type SendOptions = NonNullable<Parameters<Bot["api"]["sendMessage"]>[2]>;

export function isHtmlParseError(err: unknown): boolean {
    if (typeof err !== "object" || err === null) return false;
    const code = (err as { error_code?: unknown }).error_code;
    if (code !== 400) return false;
    const description = (err as { description?: unknown }).description;
    const message = (err as { message?: unknown }).message;
    const text =
        (typeof description === "string" ? description : "") +
        " " +
        (typeof message === "string" ? message : "");
    return /can't parse entities|parse entities|unsupported start tag|unexpected end tag|unclosed/i.test(
        text,
    );
}

function extractMessageId(sent: unknown): string | undefined {
    if (typeof sent !== "object" || sent === null) return undefined;
    const raw = (sent as { message_id?: unknown }).message_id;
    if (typeof raw === "number" && Number.isSafeInteger(raw)) return String(raw);
    if (typeof raw === "string" && raw.trim()) return raw.trim();
    return undefined;
}

async function sendChunked(
    send: (text: string, opts: SendOptions) => Promise<unknown>,
    html: string,
    opts?: SendOptions,
): Promise<string | undefined> {
    const clean = sanitizeTelegramHtml(html);
    if (!clean) return undefined;
    const { reply_markup, reply_parameters, parse_mode: _ignored, ...shared } = opts ?? {};
    const chunks = splitTelegramHtml(clean, 4000);
    let lastMessageId: string | undefined;
    for (let i = 0; i < chunks.length; i++) {
        const isFirst = i === 0;
        const isLast = i === chunks.length - 1;
        const chunkOpts: SendOptions = {
            ...shared,
            parse_mode: "HTML",
            ...(isFirst && reply_parameters ? { reply_parameters } : {}),
            ...(isLast && reply_markup ? { reply_markup } : {}),
        };
        try {
            const sent = await send(chunks[i], chunkOpts);
            lastMessageId = extractMessageId(sent) ?? lastMessageId;
        } catch (err) {
            if (!isHtmlParseError(err)) throw err;
            console.warn("[telegram-companion] HTML rejected, falling back to plain text");
            const plainChunks = splitPlainText(stripTelegramHtml(chunks[i]), 4000);
            for (let j = 0; j < plainChunks.length; j++) {
                const sent = await send(plainChunks[j], {
                    ...shared,
                    ...(isFirst && j === 0 && reply_parameters ? { reply_parameters } : {}),
                    ...(isLast && j === plainChunks.length - 1 && reply_markup
                        ? { reply_markup }
                        : {}),
                });
                lastMessageId = extractMessageId(sent) ?? lastMessageId;
            }
        }
    }
    return lastMessageId;
}

export function replySafeHtml(
    ctx: Context,
    html: string,
    opts?: SendOptions,
): Promise<string | undefined> {
    return sendChunked((text, o) => ctx.reply(text, o), html, opts);
}

export function sendSafeHtml(
    bot: Bot,
    chatId: number,
    html: string,
    opts?: SendOptions,
): Promise<string | undefined> {
    return sendChunked((text, o) => bot.api.sendMessage(chatId, text, o), html, opts);
}

export async function editSafeHtml(
    edit: (text: string, opts: { parse_mode?: "HTML" }) => Promise<unknown>,
    html: string,
): Promise<void> {
    const clean = sanitizeTelegramHtml(html);
    try {
        await edit(clean, { parse_mode: "HTML" });
    } catch (err) {
        if (!isHtmlParseError(err)) throw err;
        console.warn("[telegram-companion] HTML edit rejected, falling back to plain text");
        await edit(stripTelegramHtml(clean), {});
    }
}

export async function sendSafePhotoHtml<T>(
    send: (caption: string, opts: { parse_mode?: "HTML" }) => Promise<T>,
    html: string,
): Promise<T> {
    const clean = sanitizeTelegramHtml(html);
    try {
        return await send(clean, { parse_mode: "HTML" });
    } catch (err) {
        if (!isHtmlParseError(err)) throw err;
        console.warn(
            "[telegram-companion] Photo caption HTML rejected, falling back to plain text",
        );
        return await send(stripTelegramHtml(clean), {});
    }
}
