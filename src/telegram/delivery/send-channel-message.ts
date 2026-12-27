import { InputFile, type Bot, type Context } from "grammy";
import type { ActionButton, OutboundMessage, SendResult } from "../../channels/channel-contract";
import { renderTelegramMessage } from "../../channels/render-telegram-message";
import { sanitizeTelegramHtml } from "../../platform/telegram-html";
import { editSafeHtml, replySafeHtml, sendSafeHtml, sendSafePhotoHtml } from "./send-safe-html";

type SendOptions = NonNullable<Parameters<Bot["api"]["sendMessage"]>[2]>;

function toInlineKeyboard(actions: ActionButton[][] | undefined) {
    if (!actions?.length) return undefined;
    const rows = actions
        .filter((row) => row.length > 0)
        .map((row) =>
            row.map((btn) => ({
                text: btn.label,
                callback_data: btn.actionId,
            })),
        );
    return rows.length ? { inline_keyboard: rows } : undefined;
}

function buildSendOptions(msg: OutboundMessage): SendOptions {
    const opts: SendOptions = {};
    const markup = toInlineKeyboard(msg.actions);
    if (markup) opts.reply_markup = markup;
    if (msg.options?.silent) opts.disable_notification = true;
    if (msg.options?.protectContent) opts.protect_content = true;
    if (msg.options?.disableLinkPreview) opts.link_preview_options = { is_disabled: true };
    return opts;
}

export async function replyChannelMessage(ctx: Context, msg: OutboundMessage): Promise<SendResult> {
    const html = renderTelegramMessage(msg.blocks);
    const clean = sanitizeTelegramHtml(html);
    const opts = buildSendOptions(msg);
    const markup = toInlineKeyboard(msg.actions);
    const image = msg.attachments?.find((a) => a.kind === "image");
    const sharedPhotoOpts = {
        ...(markup ? { reply_markup: markup } : {}),
        ...(opts.disable_notification ? { disable_notification: true } : {}),
        ...(opts.protect_content ? { protect_content: true } : {}),
    };
    if (image && clean.length <= 1000) {
        try {
            const sent = await sendSafePhotoHtml(
                (caption, parseOpts) =>
                    ctx.replyWithPhoto(new InputFile(image.bytes, image.filename), {
                        caption,
                        ...parseOpts,
                        ...sharedPhotoOpts,
                    }),
                clean,
            );
            return { messageId: String(sent.message_id) };
        } catch {
            // Fall through to text message if photo upload fails.
        }
    } else if (image) {
        await ctx
            .replyWithPhoto(new InputFile(image.bytes, image.filename), {
                ...(opts.disable_notification ? { disable_notification: true } : {}),
                ...(opts.protect_content ? { protect_content: true } : {}),
            })
            .catch(() => {});
    }
    const messageId = await replySafeHtml(ctx, html, opts);
    return messageId ? { messageId } : {};
}

export async function sendChannelMessage(
    bot: Bot,
    chatId: string | number,
    msg: OutboundMessage,
): Promise<SendResult> {
    const numericId = Number(chatId);
    if (!Number.isSafeInteger(numericId)) return {};
    const html = renderTelegramMessage(msg.blocks);
    const opts = buildSendOptions(msg);
    const image = msg.attachments?.find((a) => a.kind === "image");
    if (image) {
        await bot.api
            .sendPhoto(numericId, new InputFile(image.bytes, image.filename), {
                ...(opts.disable_notification ? { disable_notification: true } : {}),
                ...(opts.protect_content ? { protect_content: true } : {}),
            })
            .catch(() => {});
    }
    const messageId = await sendSafeHtml(bot, numericId, html, opts);
    return messageId ? { messageId } : {};
}

export async function editChannelMessage(
    bot: Bot,
    chatId: string | number,
    messageId: string | number,
    msg: OutboundMessage,
): Promise<void> {
    const numericChat = Number(chatId);
    const numericMsg = Number(messageId);
    if (!Number.isSafeInteger(numericChat) || !Number.isSafeInteger(numericMsg)) return;
    const html = renderTelegramMessage(msg.blocks);
    const markup = toInlineKeyboard(msg.actions);
    await editSafeHtml(
        (safe, parseOpts) =>
            bot.api.editMessageText(numericChat, numericMsg, safe, {
                ...parseOpts,
                ...(markup ? { reply_markup: markup } : {}),
            }),
        html,
    );
}
