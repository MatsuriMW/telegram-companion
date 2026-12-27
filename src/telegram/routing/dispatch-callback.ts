import { sendVoice, chatAnswer } from "../delivery/reply-to-chat";
import { editSafeHtml, replySafeHtml } from "../delivery/send-safe-html";
import { moodOf } from "../../chat/detect-mood";
import type { CommandContext } from "../commands/command-menu";
import { dispatchCompanionCallback } from "./dispatch-companion-callback";
import { notifyPlugin } from "../../integrations/nautilus-notify";
import { tr } from "../../localization/select-interface-language";
import type { Context, Filter } from "grammy";

export async function dispatchCallback(
    ctx: Filter<Context, "callback_query:data">,
    plugin: CommandContext,
) {
    const { app } = plugin;
    const data = String(ctx.callbackQuery.data);
    const [pre, act, id, extra] = data.split("|");
    const mine = pre === "co";
    if (mine && (!act || !id || extra !== undefined)) {
        await ctx.answerCallbackQuery({ text: tr("无效操作", "Invalid action") });
        return;
    }
    const co = plugin.companion.on() ? plugin.companion : null;
    const nn = notifyPlugin(app);
    if (mine ? !co : !nn?.onTgCallback) {
        await ctx.answerCallbackQuery({
            text: mine
                ? tr(
                      "这台设备上没开陪伴，到电脑上再点一次",
                      "The companion is off on this device; tap again on your computer",
                  )
                : tr(
                      "这台设备上没有「任务提醒」插件，到电脑上再点一次",
                      "This device doesn't have the reminders plugin; tap again on your computer",
                  ),
        });
        return;
    }
    // 🔊 念给我听：在那条回复下面回一条语音
    // 📝 看文字 / 收起文字：文字放进这条语音的说明里；太长放不下（说明最多 1024 字）就回一条文字
    if (mine && co && (act === "vtxt" || act === "vhide")) {
        const html = co.voice.voiceText(id);
        if (!html) {
            await ctx.answerCallbackQuery({
                text: tr("这条太久了，原文找不到了", "That message is too old to show its text"),
            });
            return;
        }
        await ctx.answerCallbackQuery();
        const show = act === "vtxt";
        const at = ctx.callbackQuery.message?.message_id;
        if (show && html.length > 1000) {
            await replySafeHtml(
                ctx,
                html,
                at ? { reply_parameters: { message_id: at } } : undefined,
            );
            return;
        }
        await editSafeHtml(
            (text, opts) =>
                ctx.editMessageCaption({
                    caption: text,
                    ...opts,
                    reply_markup: co.voice.textButton(id, show),
                }),
            show ? html : "",
        ).catch(() => console.error("[telegram-companion] Caption update failed"));
        return;
    }
    if (mine && act === "chat" && co) {
        const text = co.corrections.take(id);
        if (!text) {
            await ctx.answerCallbackQuery({
                text: tr("这条提示已过期", "That prompt has expired"),
            });
            return;
        }
        await ctx.answerCallbackQuery();
        await co.chat.chatStart("auto", moodOf(co.cfg, text) || "chat");
        await chatAnswer(ctx, co, text);
        return;
    }
    if (mine && act === "tts" && co) {
        const html = co.voice.voiceText(id);
        await ctx.answerCallbackQuery({
            text: html
                ? tr("🎙 在录，稍等……", "🎙 Recording, one moment…")
                : tr("这条太久了，原文找不到了", "That reply is too old to read out"),
        });
        if (html) await sendVoice(ctx, co, html, ctx.callbackQuery.message?.message_id);
        return;
    }
    try {
        const r = mine
            ? await dispatchCompanionCallback(plugin.companion, act, id)
            : await nn?.onTgCallback?.(data);
        await ctx.answerCallbackQuery({ text: r?.toast ?? "" });
        if (r?.edit)
            await editSafeHtml(
                (text, opts) => ctx.editMessageText(text, { ...opts, reply_markup: r.markup }),
                r.edit,
            );
    } catch {
        await ctx
            .answerCallbackQuery({ text: tr("操作失败，请重试", "Action failed. Try again.") })
            .catch(() => {});
    }
}
