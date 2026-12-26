import type { TGInboxSettings } from "../../settings/plugin-settings";
import type { Context } from "grammy";

export async function executePostAction(ctx: Context, settings: TGInboxSettings): Promise<void> {
    if (settings.action_after_reception === "delete") {
        try {
            await ctx.deleteMessage();
            return;
        } catch (err) {
            console.warn("Failed to delete message, falling back to reaction:", err);
        }
    }

    try {
        await ctx.react("❤");
    } catch (err) {
        console.error("Failed to set reaction:", err);
    }
}

export function handleVaultError(ctx: Context, err: Error, context: string): void {
    console.error(`Failed to ${context}. Error: ${err.message}`, err);
    ctx.reply(`Failed to ${context}. Error: ${err.message}`).catch(() => {});
}
