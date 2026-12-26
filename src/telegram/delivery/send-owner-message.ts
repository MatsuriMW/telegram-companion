import type { Bot } from "grammy";

export type InlineKeyboard = { inline_keyboard: { text: string; callback_data: string }[][] };
export async function sendOwnerMessage(
    bot: Bot | undefined,
    chat: number | undefined,
    html: string,
    markup: InlineKeyboard | null = null,
): Promise<boolean> {
    if (!bot || !chat) return false;
    try {
        await bot.api.sendMessage(chat, html, {
            parse_mode: "HTML",
            ...(markup ? { reply_markup: markup } : {}),
        });
        return true;
    } catch {
        console.error("[telegram-companion] Delivery failed");
        return false;
    }
}
