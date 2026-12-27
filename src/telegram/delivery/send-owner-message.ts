import type { Bot } from "grammy";
import { sendSafeHtml } from "./send-safe-html";

export type InlineKeyboard = { inline_keyboard: { text: string; callback_data: string }[][] };
export async function sendOwnerMessage(
    bot: Bot | undefined,
    chat: number | undefined,
    html: string,
    markup: InlineKeyboard | null = null,
): Promise<boolean> {
    if (!bot || !chat) return false;
    try {
        await sendSafeHtml(bot, chat, html, markup ? { reply_markup: markup } : undefined);
        return true;
    } catch {
        console.error("[telegram-companion] Delivery failed");
        return false;
    }
}
