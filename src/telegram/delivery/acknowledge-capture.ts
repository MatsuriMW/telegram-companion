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

export async function reportMessageFailure(ctx: Context, err?: unknown): Promise<void> {
    const raw =
        err instanceof Error
            ? err.message
            : typeof err === "object" &&
                err !== null &&
                "description" in err &&
                typeof err.description === "string"
              ? err.description
              : "";
    let message: string;
    if (/unclosed yaml frontmatter/i.test(raw)) {
        message = tr(
            "保存失败：目标笔记的 YAML frontmatter（---）未闭合，请先补全。",
            "Couldn't save: the target note has unclosed YAML frontmatter (---).",
        );
    } else if (/daily note|找不到日记|no daily note|cannot find daily/i.test(raw)) {
        message = tr(
            "保存失败：找不到今天的日记，请检查「日记」核心插件设置。",
            "Couldn't save: could not find today's daily note. Check the Daily notes settings.",
        );
    } else if (/file is too big|too large|20\s*mb/i.test(raw)) {
        message = tr(
            "附件超过 Telegram Bot API 20MB 上限，无法下载。",
            "This attachment exceeds the Telegram Bot API 20MB limit and cannot be downloaded.",
        );
    } else {
        message = tr(
            "处理失败，请检查笔记和插件设置。",
            "Couldn't process the message. Check the note and plugin settings.",
        );
    }
    await ctx.reply(message).catch(() => {});
}
