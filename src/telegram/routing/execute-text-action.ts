import type { PrivateQueries } from "../commands/private-queries";
import { reportMessageFailure, executePostAction } from "../delivery/acknowledge-capture";
import { replyChannelMessage } from "../delivery/send-channel-message";
import { replySafeHtml } from "../delivery/send-safe-html";
import { chatAnswer, replyDaySummary } from "../delivery/reply-to-chat";
import { executeCompanionCommand } from "../commands/companion-actions";
import { executeSchedule } from "../commands/schedule-actions";
import { executeReminder } from "../commands/reminder-actions";
import { thinkingStages } from "../delivery/show-progress";
import { builtins } from "../../commands/builtin-actions";
import { chooseTextAction } from "../../dispatch/choose-text-action";
import { buildNowResponse } from "../../dispatch/build-now-response";
import { buildReviewResponse } from "../../dispatch/build-review-response";
import { buildMeResponse } from "../../dispatch/build-me-response";
import { authorizedPrivate } from "../access/authorize-private-query";
import { helpDocument, type CommandContext } from "../commands/command-menu";
import { quickReply } from "../../chat/render-quick-reply";
import { askWithJournal } from "../../commands/ask-with-journal";
import { generateContentFromTemplate } from "../../capture/render-message-template";
import type { VaultWriter } from "../../capture/save-message";
import type { MessageUpdate } from "../inbound-message";
import { agentDeckPlugin } from "../../integrations/agent-deck/agent-deck-plugin";
import { spiralPlugin } from "../../integrations/nautilus-spiral";
import { notifyPlugin } from "../../integrations/nautilus-notify";
import { noteLine, askText } from "../../commands/render-command-content";
import { moodOf } from "../../chat/detect-mood";
import { tr } from "../../localization/select-interface-language";
import { moment } from "obsidian";
import type { Context } from "grammy";

export async function executeTextAction(
    ctx: Context,
    plugin: CommandContext,
    vaultWriter: VaultWriter,
    queries: PrivateQueries,
    override?: { text: string; fromVoice?: boolean },
) {
    const { app, settings, companion } = plugin;
    const rawMsg = ctx.msg as MessageUpdate;
    const msg = override ? ({ ...rawMsg, text: override.text } as MessageUpdate) : rawMsg;

    const co = plugin.companion.on() ? plugin.companion : null;
    const naut = spiralPlugin(app);
    const nn = notifyPlugin(app);
    const hasDeck = !!agentDeckPlugin(app) && !!settings.contextBridge.agentDeck;
    const at = moment(msg.date * 1e3);

    try {
        let action = chooseTextAction({
            text: msg.text || "",
            commands: settings.custom_commands,
            aliases: builtins(),
            cfg: co?.cfg ?? null,
            inChat: co?.chat.chatActive() ?? false,
            replyingToBot: !!msg.reply_to_message?.from?.is_bot,
            agentDeck: hasDeck,
            reminders: {
                pushWorkout: !!nn?.pushWorkout,
                pushStale: !!nn?.pushStale,
                pushCards: !!nn?.pushCards,
                pushInsight: !!nn?.pushInsight,
            },
            schedule: {
                capacityText: !!naut?.capacityText,
                tgBreakStart: !!naut?.tgBreakStart,
                tgBreakEnd: !!naut?.tgBreakEnd,
                markDay: !!naut?.markDay,
                breakWord: naut?.settings.breakState?.word,
            },
        });
        // Voice transcripts must never dispatch private reserved commands.
        if (override?.fromVoice && action.kind === "private") {
            action =
                co && co.chat.chatActive()
                    ? { kind: "chat", said: msg.text || "", enter: false }
                    : { kind: "capture", noted: false };
        }
        switch (action.kind) {
            case "private":
                return await queries.run(ctx, action.request);
            case "now": {
                const showDeck =
                    !!settings.contextBridge.agentDeck && authorizedPrivate(ctx, settings);
                const result = await buildNowResponse(app, { showAgentDeck: showDeck });
                if (result.rawHtml) await replySafeHtml(ctx, result.rawHtml);
                else await replyChannelMessage(ctx, result.message);
                return;
            }
            case "review": {
                const msgOut = await buildReviewResponse(
                    plugin,
                    action.project,
                    authorizedPrivate(ctx, settings),
                );
                await replyChannelMessage(ctx, msgOut);
                return;
            }
            case "me": {
                if (co) {
                    const msgOut = await buildMeResponse(plugin, authorizedPrivate(ctx, settings));
                    await replyChannelMessage(ctx, msgOut);
                }
                return;
            }
            case "note": {
                const { custom } = action;
                if (!custom.rest) {
                    await ctx.reply(
                        tr(
                            `📌 后面跟上要记的内容：${custom.word} 内容`,
                            `📌 Put what to save after it: ${custom.word} text`,
                        ),
                    );
                    return;
                }
                const { content, hasTime } = noteLine(custom.cmd.format, custom.rest, at);
                if (custom.cmd.path.trim())
                    await vaultWriter.appendToNote(custom.cmd.path.trim(), content);
                else await vaultWriter.insertMessageToVault(content, msg, { hasTime });
                await executePostAction(ctx, settings);
                return;
            }
            case "ask": {
                const { custom } = action;
                if (!co) {
                    await ctx.reply(
                        tr(
                            "💭 这条命令要用模型，先在插件设置里开启陪伴",
                            "💭 This command needs the model; turn on the companion in the plugin settings first",
                        ),
                    );
                    return;
                }
                const ask = askText(custom.cmd.prompt, custom.rest);
                await co.progress.withThinking(ctx, thinkingStages("chat"), () =>
                    askWithJournal(co, ask),
                );
                return;
            }
            case "help": {
                await replyChannelMessage(ctx, helpDocument(plugin));
                return;
            }
            case "reminder":
                if (nn) await executeReminder(ctx, nn, companion.progress, action.command);
                return;
            case "schedule":
                if (naut) await executeSchedule(ctx, naut, co, settings, vaultWriter, action);
                return;
            case "capture": {
                let content = generateContentFromTemplate(msg, settings);
                if (action.noted) content = content.replace(/记[:：\s]+/, "");
                if (!content.trim()) return;
                const recorded = await vaultWriter.insertMessageToVault(content, msg);
                await executePostAction(ctx, settings);
                if ("implicitFromAutoChat" in action && action.implicitFromAutoChat && co) {
                    const id = co.corrections.keep(msg.text || "");
                    const label = (recorded?.day ?? at).format("M-DD");
                    await ctx
                        .reply(
                            tr(
                                `📝 较长内容已记入 ${label} 日记`,
                                `📝 Saved longer message to ${label} note`,
                            ),
                            {
                                disable_notification: true,
                                reply_markup: {
                                    inline_keyboard: [
                                        [
                                            {
                                                text: tr(
                                                    "💬 其实我想聊这条",
                                                    "💬 Actually, chat about this",
                                                ),
                                                callback_data: `co|chat|${id}`,
                                            },
                                        ],
                                    ],
                                },
                            },
                        )
                        .catch(() => {});
                }
                return;
            }
            default:
                if (!co) return;
                switch (action.kind) {
                    case "companion":
                        await executeCompanionCommand(ctx, co, action.command);
                        return;
                    case "sleep": {
                        const { said } = action;
                        if (co.state.chat) await co.chat.chatEnd();
                        const recorded = await vaultWriter.insertMessageToVault(
                            `- **${at.format("HH:mm")}** ${said}`,
                            msg,
                        );
                        await executePostAction(ctx, settings);
                        await replyDaySummary(ctx, co, msg, recorded);
                        return;
                    }
                    case "summary": {
                        await replyDaySummary(ctx, co, msg);
                        return;
                    }
                    case "quick": {
                        const quick = await quickReply(co, action.hit);
                        if (quick.chat) await co.chat.chatStart("auto");
                        await replySafeHtml(ctx, quick.html);
                        return;
                    }
                    case "chat": {
                        if (action.enter)
                            await co.chat.chatStart("auto", moodOf(co.cfg, action.said) || "chat");
                        await chatAnswer(ctx, co, action.said);
                        return;
                    }
                    default:
                        action satisfies never;
                }
        }
    } catch (err) {
        await reportMessageFailure(ctx, err);
    }
}
