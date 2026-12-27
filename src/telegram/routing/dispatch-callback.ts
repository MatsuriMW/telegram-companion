import { sendVoice, chatAnswer } from "../delivery/reply-to-chat";
import { editSafeHtml, replySafeHtml } from "../delivery/send-safe-html";
import { executeCompanionCommand } from "../commands/companion-actions";
import { executeReminder } from "../commands/reminder-actions";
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

    if (mine && act === "nav") {
        if (!nn) {
            await ctx.answerCallbackQuery({
                text: tr(
                    "这台设备上没有「任务提醒」插件",
                    "This device doesn't have the reminders plugin",
                ),
            });
            return;
        }
        await ctx.answerCallbackQuery();
        if (id === "stale") await executeReminder(ctx, nn, plugin.companion.progress, "stale");
        else if (id === "cards") await executeReminder(ctx, nn, plugin.companion.progress, "cards");
        else if (id === "week")
            await executeReminder(ctx, nn, plugin.companion.progress, "insight");
        return;
    }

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

    if (mine && act === "me" && co) {
        await ctx.answerCallbackQuery();
        if (id === "refresh") await executeCompanionCommand(ctx, co, "refresh");
        else if (id === "model") await executeCompanionCommand(ctx, co, "model");
        else if (id === "persona") await executeCompanionCommand(ctx, co, "persona");
        else if (id === "mode") {
            const target = co.chat.chatActive() ? "exit" : "enter";
            await executeCompanionCommand(ctx, co, target);
        }
        return;
    }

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
