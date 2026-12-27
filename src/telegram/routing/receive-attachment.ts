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

const MAX_TELEGRAM_DOWNLOAD_BYTES = 20 * 1024 * 1024;

function messageFileSize(msg: MessageUpdate): number {
    return (
        msg.document?.file_size ??
        msg.video?.file_size ??
        msg.audio?.file_size ??
        msg.voice?.file_size ??
        msg.video_note?.file_size ??
        msg.animation?.file_size ??
        0
    );
}

function isFileTooBigError(err: unknown): boolean {
    if (typeof err !== "object" || err === null) return false;
    const desc = (err as { description?: unknown }).description;
    const message = (err as { message?: unknown }).message;
    const text =
        (typeof desc === "string" ? desc : "") + " " + (typeof message === "string" ? message : "");
    return /file is too big|too large|20\s*mb/i.test(text);
}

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
            if (messageFileSize(msg) > MAX_TELEGRAM_DOWNLOAD_BYTES) {
                throw new Error("file is too big");
            }
            const file = await ctx.getFile();
            const filename = generateFilename(msg, file);
            const savedFilename = await downloadAndSaveFile(
                vaultWriter.getVault(),
                getFileUrl(file, ctx.api.token),
                filename,
                settings.download_dir,
            );
            mediaEmbed = embedFor(savedFilename, msg, settings.image_scale);
        } catch (err) {
            await ctx
                .reply(
                    isFileTooBigError(err)
                        ? tr(
                              "附件超过 Telegram Bot API 20MB 上限，无法下载，已保留原消息。",
                              "Attachment exceeds the Telegram Bot API 20MB limit and cannot be downloaded. The original message was kept.",
                          )
                        : tr(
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
    } catch (err) {
        await reportMessageFailure(ctx, err);
    }
}
