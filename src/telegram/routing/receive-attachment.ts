import { handleVaultError, executePostAction } from "../delivery/acknowledge-capture";
import { mediaEmbed as embedFor } from "../../capture/format-media-embed";
import type { TGInboxSettings } from "../../settings/plugin-settings";
import { generateContentFromTemplate } from "../../capture/render-message-template";
import { downloadAndSaveFile } from "../media/save-attachment";
import { getFileUrl } from "../media/telegram-file-location";
import type { VaultWriter } from "../../capture/save-message";
import { generateFilename } from "../media/attachment-filename";
import type { MessageUpdate } from "../inbound-message";
import type { Context } from "grammy";

export async function receiveAttachment(
    ctx: Context,
    settings: TGInboxSettings,
    vaultWriter: VaultWriter,
) {
    const msg = ctx.msg as MessageUpdate;
    let mediaEmbed = "";

    if (settings.download_media) {
        const file = await ctx.getFile();
        const filename_ext = generateFilename(msg, file);
        const url = getFileUrl(file, ctx.api.token);

        const downloadResult = await downloadAndSaveFile(
            vaultWriter.getVault(),
            url,
            filename_ext,
            settings.download_dir,
        );

        if (downloadResult) {
            mediaEmbed = embedFor(filename_ext, msg, settings.image_scale);
        } else {
            await ctx.reply(`Failed to download media. File: ${filename_ext}`);
        }
    }

    // The template can place the embed itself via {{media}} (kept unescaped),
    // so frontmatter authored in the template stays at the top of the note.
    let content = generateContentFromTemplate(msg, settings, mediaEmbed);

    // Backward-compat: if the template doesn't reference {{media}}, fall back to
    // the legacy behavior of prepending the embed.
    const templateUsesMedia = /\{\{[{&]?\s*media\s*\}{2,3}/.test(settings.message_template ?? "");
    if (mediaEmbed && !templateUsesMedia) {
        if (settings.as_list_items) {
            // List mode: the caption is the parent item and the media hangs under it,
            // so the words and the picture stay in one block.
            content = content.trim() ? `${content.trim()}\n\t- ${mediaEmbed}` : mediaEmbed;
        } else {
            content = `${mediaEmbed}\n${content}`;
        }
    }

    if (content.length === 0) {
        console.debug("No content to insert. Skipping.");
        return;
    }

    try {
        await vaultWriter.insertMessageToVault(content, msg);
        await executePostAction(ctx, settings);
    } catch (err) {
        handleVaultError(ctx, err as Error, "insert media message to vault");
    }
}
