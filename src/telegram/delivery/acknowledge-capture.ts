import { tr } from "../../localization/select-interface-language";
import type { PluginSettings } from "../../settings/plugin-settings";
import type { Context } from "grammy";

export async function executePostAction(ctx: Context, settings: PluginSettings): Promise<void> {
    if (settings.action_after_reception === "delete") {
        try {
            await ctx.deleteMessage();
            return;
        } catch {
            console.warn("Failed to delete message, falling back to reaction");
        }
    }

    try {
        await ctx.react("❤");
    } catch {
        console.error("Failed to set reaction");
    }
}

export async function reportMessageFailure(ctx: Context): Promise<void> {
    await ctx
        .reply(
            tr(
                "处理失败，请检查笔记和插件设置。",
                "Couldn't process the message. Check the note and plugin settings.",
            ),
        )
        .catch(() => {});
}
