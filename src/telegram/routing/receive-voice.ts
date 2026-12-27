import type { Context } from "grammy";
import { requestUrl } from "obsidian";
import { mediaEmbed as embedFor } from "../../capture/format-media-embed";
import { generateContentFromTemplate } from "../../capture/render-message-template";
import type { VaultWriter } from "../../capture/save-message";
import { tr } from "../../localization/select-interface-language";
import type { CommandContext } from "../commands/command-menu";
import type { PrivateQueries } from "../commands/private-queries";
import { executePostAction, reportMessageFailure } from "../delivery/acknowledge-capture";
import type { MessageUpdate } from "../inbound-message";
import { generateFilename } from "../media/attachment-filename";
import { saveAttachmentBytes } from "../media/save-attachment";
import { getExt, getFileUrl } from "../media/telegram-file-location";
import { executeTextAction } from "./execute-text-action";
import { receiveAttachment } from "./receive-attachment";

const MAX_TELEGRAM_DOWNLOAD_BYTES = 20 * 1024 * 1024;

function buildVoiceEntry(
    msg: MessageUpdate,
    settings: CommandContext["settings"],
    transcript: string,
    mediaEmbed: string,
): string {
    const templateUsesMedia = /\{\{[{&]?\s*media\s*\}{2,3}/.test(settings.message_template ?? "");
    const logicalMsg = transcript
        ? ({
              ...msg,
              text: msg.caption ? `${transcript}\n${msg.caption}` : transcript,
          } as MessageUpdate)
        : msg;
    let content = generateContentFromTemplate(logicalMsg, settings, mediaEmbed);
    if (mediaEmbed && !templateUsesMedia) {
        if (settings.as_list_items) {
            content = content.trim() ? `${content.trim()}\n\t- ${mediaEmbed}` : mediaEmbed;
        } else {
            content = content.trim() ? `${mediaEmbed}\n${content}` : mediaEmbed;
        }
    }
    return content;
}

/**
 * Handles `message:voice` updates only (`audio` and `channel_post` stay on the
 * attachment path). When `stt_command` is empty it delegates directly to
 * `receiveAttachment`.
 */
export async function receiveVoice(
    ctx: Context,
    plugin: CommandContext,
    vaultWriter: VaultWriter,
    queries: PrivateQueries,
): Promise<void> {
    const { settings, companion } = plugin;
    const sttCommand = (settings.stt_command ?? "").trim();
    const msg = ctx.msg as MessageUpdate;
    if (!sttCommand || !msg.voice) {
        await receiveAttachment(ctx, settings, vaultWriter);
        return;
    }
    if ((msg.voice.file_size ?? 0) > MAX_TELEGRAM_DOWNLOAD_BYTES) {
        await receiveAttachment(ctx, settings, vaultWriter);
        return;
    }

    const co = companion.on() ? companion : null;
    const inChat = Boolean(co?.chat.chatActive());

    let file;
    let data: ArrayBuffer;
    try {
        file = await ctx.getFile();
        data = (await requestUrl(getFileUrl(file, ctx.api.token))).arrayBuffer;
        if (!data?.byteLength) throw new Error("Empty voice download");
    } catch {
        if (!settings.download_media) {
            await ctx
                .reply(
                    tr(
                        "🎙 语音下载失败，未能转写。",
                        "🎙 Failed to download voice message for transcription.",
                    ),
                    { disable_notification: true },
                )
                .catch(() => {});
        }
        await receiveAttachment(ctx, settings, vaultWriter);
        return;
    }

    const ext = getExt(file.file_path || "");
    const bytes = new Uint8Array(data);

    let chatSttFailed = false;
    if (inChat && co) {
        try {
            const transcript = await companion.transcriber.transcribeBytes(
                sttCommand,
                bytes,
                ext === "bin" ? "ogg" : ext,
            );
            await executeTextAction(ctx, plugin, vaultWriter, queries, {
                text: transcript,
                fromVoice: true,
            });
            return;
        } catch {
            chatSttFailed = true;
            console.warn("[telegram-companion] Voice transcription failed in chat mode");
        }
    }

    let mediaEmbed = "";
    if (settings.download_media) {
        try {
            const filename = generateFilename(msg, file);
            const savedFilename = await saveAttachmentBytes(
                vaultWriter.getVault(),
                data,
                filename,
                settings.download_dir,
            );
            mediaEmbed = embedFor(savedFilename, msg, settings.image_scale);
        } catch {
            await ctx
                .reply(
                    tr(
                        "附件下载失败，将尝试保留转写文字。",
                        "Failed to save the audio file. Trying to keep the transcript.",
                    ),
                    { disable_notification: true },
                )
                .catch(() => {});
        }
    }

    let transcript = "";
    let sttFailed = chatSttFailed;
    if (!chatSttFailed) {
        try {
            transcript = await companion.transcriber.transcribeBytes(
                sttCommand,
                bytes,
                ext === "bin" ? "ogg" : ext,
            );
        } catch {
            sttFailed = true;
            console.warn("[telegram-companion] Voice transcription failed in record mode");
        }
    }

    if (sttFailed) {
        await ctx
            .reply(
                mediaEmbed
                    ? tr(
                          "🎙 语音转写失败，已保留原音频。",
                          "🎙 Voice transcription failed. The audio was kept.",
                      )
                    : tr(
                          "🎙 语音转写失败，未保存音频文件。",
                          "🎙 Voice transcription failed and no audio file was saved.",
                      ),
                { disable_notification: true },
            )
            .catch(() => {});
    }

    try {
        const content = buildVoiceEntry(msg, settings, transcript, mediaEmbed);
        if (!content.trim()) return;
        await vaultWriter.insertMessageToVault(content, msg);
        if (!settings.download_media || mediaEmbed) {
            if (transcript || mediaEmbed) await executePostAction(ctx, settings);
        }
    } catch (err) {
        await reportMessageFailure(ctx, err);
    }
}
