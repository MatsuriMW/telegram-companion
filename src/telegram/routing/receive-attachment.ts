import { tr } from "../../localization/select-interface-language";
import { reportMessageFailure, executePostAction } from "../delivery/acknowledge-capture";
import { mediaEmbed as embedFor } from "../../capture/format-media-embed";
import type { PluginSettings } from "../../settings/plugin-settings";
import { generateContentFromTemplate } from "../../capture/render-message-template";
import { downloadAndSaveFile } from "../media/save-attachment";
import { getFileUrl } from "../media/telegram-file-location";
import type { VaultWriter } from "../../capture/save-message";
import { generateFilename } from "../media/attachment-filename";
import type { MessageUpdate } from "../inbound-message";
import type { Context } from "grammy";

export async function receiveAttachment(
    ctx: Context,
    settings: PluginSettings,
    vaultWriter: VaultWriter,
) {
    const msg = ctx.msg as MessageUpdate;
    let mediaEmbed = "";

    const download = settings.download_media;
    if (download) {
        try {
            const file = await ctx.getFile();
            const filename = generateFilename(msg, file);
            await downloadAndSaveFile(
                vaultWriter.getVault(),
                getFileUrl(file, ctx.api.token),
                filename,
                settings.download_dir,
            );
            mediaEmbed = embedFor(filename, msg, settings.image_scale);
        } catch {
            await ctx
                .reply(
                    tr(
                        "附件下载失败，已保留原消息。",
                        "Failed to download media. The original message was kept.",
                    ),
                )
                .catch(() => {});
        }
    }

    // The template can place the embed itself via {{media}} (kept unescaped),
    // so frontmatter authored in the template stays at the top of the note.
    try {
        let content = generateContentFromTemplate(msg, settings, mediaEmbed);

        const templateUsesMedia = /\{\{[{&]?\s*media\s*\}{2,3}/.test(
            settings.message_template ?? "",
        );
        if (mediaEmbed && !templateUsesMedia) {
            if (settings.as_list_items) {
                // List mode: the caption is the parent item and the media hangs under it,
                // so the words and the picture stay in one block.
                content = content.trim() ? `${content.trim()}\n\t- ${mediaEmbed}` : mediaEmbed;
            } else {
                content = `${mediaEmbed}\n${content}`;
            }
        }

        if (!content.trim()) return;
        await vaultWriter.insertMessageToVault(content, msg);
        if (!download || mediaEmbed) await executePostAction(ctx, settings);
    } catch {
        await reportMessageFailure(ctx);
    }
}
