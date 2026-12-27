import { thinkingStages } from "./show-progress";
import { moodOf } from "../../chat/detect-mood";
import { summarizeDay } from "../../chat/summarize-day";
import type { VaultWriter } from "../../capture/save-message";
import type { MessageUpdate } from "../inbound-message";
import type { CompanionRuntime } from "../../plugin/companion-runtime";
import { tr } from "../../localization/select-interface-language";
import { postVoice } from "./upload-voice";
import { replySafeHtml } from "./send-safe-html";
import { moment } from "obsidian";
import type { Context } from "grammy";

export async function replyDaySummary(
    ctx: Context,
    co: CompanionRuntime,
    msg: MessageUpdate,
    recorded?: Awaited<ReturnType<VaultWriter["insertMessageToVault"]>>,
): Promise<void> {
    const day = recorded?.day ?? co.journal.dayAt(moment(msg.date * 1e3));
    await co.progress.withThinking(ctx, thinkingStages("summary"), () =>
        summarizeDay(co, day, recorded?.daily ? recorded.file : undefined),
    );
}

export async function chatAnswer(ctx: Context, co: CompanionRuntime, said: string): Promise<void> {
    const mood = moodOf(co.cfg, said) || co.state.chat?.mood || "chat";
    // 语音模式：只发语音，念不出来才发文字
    if (co.state.chat?.voice) {
        await co.progress.withThinking(
            ctx,
            thinkingStages(mood),
            () => co.chat.chatReply(said),
            undefined,
            (h) => sendVoice(ctx, co, h, undefined, true),
        );
        return;
    }
    const voice = co.voice.voiceMode();
    const html = await co.progress.withThinking(
        ctx,
        thinkingStages(mood),
        () => co.chat.chatReply(said),
        voice === "button" ? (h) => co.voice.voiceButton(h) : undefined,
    );
    if (html && voice === "always") await sendVoice(ctx, co, html);
}

// 语音回复：合成要等十几秒到几十秒，这期间显示「正在录音」；念不出来就发一条不响的说明
// voiceOnly：语音模式，没有文字回复：语音下面挂「📝 看文字」，念不出来时把原文发出去
export async function sendVoice(
    ctx: Context,
    co: CompanionRuntime,
    html: string,
    replyTo?: number,
    voiceOnly = false,
): Promise<void> {
    const recording = () => ctx.replyWithChatAction("record_voice").catch(() => {});
    if (co.progress.closed) return;
    void recording();
    const progress = co.progress.start(() => void recording());
    try {
        const audio = await co.voice.speak(html);
        if (!audio && voiceOnly && !co.progress.closed) await replySafeHtml(ctx, html);
        const chat = ctx.chat?.id;
        if (audio && chat && !co.progress.closed)
            await postVoice(ctx.api.token, chat, audio, {
                replyTo,
                markup: voiceOnly ? co.voice.textButton(co.voice.keepText(html), false) : undefined,
            });
    } catch {
        if (co.progress.closed) return;
        console.error("[telegram-companion] 语音回复失败");
        if (voiceOnly) await replySafeHtml(ctx, html).catch(() => {});
        await ctx
            .reply(
                tr(
                    "🔇 语音回复失败，请检查配音命令和连接",
                    "🔇 Voice reply failed. Check the command and connection.",
                ),
                { disable_notification: true },
            )
            .catch(() => {});
    } finally {
        progress.finish();
    }
}
