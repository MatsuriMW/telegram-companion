import type TGInbox from "../plugin/telegram-companion-plugin";
import { mediaEmbed as embedFor } from "../capture/format-media-embed";
import { quickReply } from "../chat/match-quick-reply";
import { esc } from "../telegram/delivery/format-telegram-html";
import { modelMessage } from "../telegram/commands/select-model";
import { personaMessage } from "../telegram/commands/select-persona";
import { chatCommand, chatTrigger } from "../chat/recognize-chat-intent";
import { askWithJournal } from "../commands/ask-with-journal";
import { dispatchCompanionCallback } from "../telegram/routing/dispatch-companion-callback";
import { moodOf } from "../chat/detect-mood";
import { summarizeDay } from "../journal/summarize-day";
import type { TGInboxSettings } from "../settings/plugin-settings";
import { generateContentFromTemplate } from "../capture/render-message-template";
import { downloadAndSaveFile } from "../telegram/media/save-attachment";
import { getFileUrl } from "../telegram/media/telegram-file-location";
import type { VaultWriter } from "../capture/save-message";
import { generateFilename } from "../telegram/media/attachment-filename";
import type { MessageUpdate } from "../telegram/inbound-message";
import type { CompanionRuntime } from "../plugin/companion-runtime";
import { spiralPlugin } from "../integrations/nautilus-spiral";
import { notifyPlugin } from "../integrations/nautilus-notify";
import { helpHtml } from "./commands";
import { askText, builtin, matchCustom, noteLine } from "./custom-commands";
import { tr } from "../localization/select-interface-language";
import { postVoice } from "../telegram/delivery/upload-voice";
import { moment } from "obsidian";
import type { Context, Bot } from "grammy";
import type { InlineKeyboardMarkup } from "grammy/types";

async function executePostAction(ctx: Context, settings: TGInboxSettings): Promise<void> {
    if (settings.action_after_reception === "delete") {
        try {
            await ctx.deleteMessage();
            return;
        } catch (err) {
            console.warn("Failed to delete message, falling back to reaction:", err);
        }
    }

    try {
        await ctx.react("❤");
    } catch (err) {
        console.error("Failed to set reaction:", err);
    }
}

function handleVaultError(ctx: Context, err: Error, context: string): void {
    console.error(`Failed to ${context}. Error: ${err.message}`, err);
    ctx.reply(`Failed to ${context}. Error: ${err.message}`).catch(() => {});
}

export function setupCommands(
    bot: Bot,
    settings: TGInboxSettings,
    vaultWriter: VaultWriter,
    plugin: TGInbox,
) {
    bot.command(["start", "help"], (ctx) => ctx.reply(helpHtml(plugin), { parse_mode: "HTML" }));

    bot.command("task", async (ctx) => {
        const task = `- [ ] ${ctx.match}`;
        try {
            await vaultWriter.insertMessageToVault(task, ctx.msg);
            await executePostAction(ctx, settings);
        } catch (err) {
            handleVaultError(ctx, err as Error, "insert task");
        }
    });
}

// 要等一会儿的回复（读日记、调模型）：先马上回一条「收到，在想……」，每隔几秒换一句进度，
// 写好后删掉这条提示、把正式回复作为新消息发出（新消息才会在手机上响，光编辑原消息不会提醒）
const THINKING: Record<string, string[]> = {
    low: [
        tr("🫂 收到了，我在……", "🫂 Got it, I'm here…"),
        tr("📖 在看你这几天的日记……", "📖 Reading your last few days…"),
        tr("✍️ 想想怎么跟你说……", "✍️ Thinking how to put it…"),
    ],
    happy: [
        tr("✨ 收到！……", "✨ Got it!…"),
        tr("📖 看看你最近都干了啥……", "📖 Looking at what you've been up to…"),
        tr("✍️ 马上……", "✍️ One moment…"),
    ],
    chat: [
        tr("💭 收到，在想……", "💭 Got it, thinking…"),
        tr("📖 翻了翻你最近的日记……", "📖 Flipping through your recent notes…"),
        tr("✍️ 在组织语言……", "✍️ Finding the words…"),
    ],
    summary: [
        tr("🌙 收到，在整理今天……", "🌙 Got it, going over today…"),
        tr("📖 在读今天的日记……", "📖 Reading today's note…"),
        tr("✍️ 在写小结……", "✍️ Writing the summary…"),
        tr("🫶 快好了……", "🫶 Almost there…"),
    ],
    profile: [
        tr("🔄 收到，在重新认识你……", "🔄 Got it, getting to know you again…"),
        tr("📖 在读这周的日记……", "📖 Reading this week's notes…"),
        tr("🧩 在整理近况……", "🧩 Sorting out what's new…"),
        tr("🫶 快好了……", "🫶 Almost there…"),
    ],
    week: [
        tr("🧭 收到，在翻这一周……", "🧭 Got it, going through the week…"),
        tr("📖 一天一天读日记……", "📖 Reading day by day…"),
        tr("🧩 在归类这周做的事……", "🧩 Grouping what you did…"),
        tr("✍️ 在写周洞察……", "✍️ Writing the weekly review…"),
        tr("🫶 快好了，再等等……", "🫶 Almost there, hang on…"),
    ],
};

// 返回发出去的回复（没发出去就是 null）；markupFor 给回复配按钮
async function withThinking(
    ctx: Context,
    stages: string[],
    work: () => Promise<string | null>,
    markupFor?: (html: string) => InlineKeyboardMarkup,
    deliver?: (html: string) => Promise<void>,
): Promise<string | null> {
    let ph: { chat: { id: number }; message_id: number } | null = null;
    let i = 0;
    try {
        ph = await ctx.reply(stages[0], { disable_notification: true });
    } catch {
        /* 发不出提示也照样往下做 */
    }
    const timer = window.setInterval(() => {
        ctx.replyWithChatAction("typing").catch(() => {});
        if (ph && i < stages.length - 1) {
            i++;
            ctx.api.editMessageText(ph.chat.id, ph.message_id, stages[i]).catch(() => {});
        }
    }, 4000);
    ctx.replyWithChatAction("typing").catch(() => {});
    try {
        const html = await work();
        window.clearInterval(timer);
        // 换一种发法（语音模式）：提示先改成「在录」，发完再删
        if (html && deliver) {
            if (ph)
                await ctx.api
                    .editMessageText(ph.chat.id, ph.message_id, tr("🎙 在录……", "🎙 Recording…"))
                    .catch(() => {});
            await deliver(html);
        }
        if (ph) await ctx.api.deleteMessage(ph.chat.id, ph.message_id).catch(() => {});
        if (html && !deliver)
            await ctx.reply(html, {
                parse_mode: "HTML",
                ...(markupFor ? { reply_markup: markupFor(html) } : {}),
            });
        return html;
    } catch (err) {
        window.clearInterval(timer);
        console.error("[telegram-companion] 生成回复", err);
        const msg =
            tr("😵 刚才卡住了，没写出来：", "😵 I got stuck and couldn't finish: ") +
            String((err as Error)?.message || err).slice(0, 120) +
            tr("\n再发一次试试？", "\\nTry sending it again?");
        if (ph) await ctx.api.editMessageText(ph.chat.id, ph.message_id, msg).catch(() => {});
        else await ctx.reply(msg).catch(() => {});
        return null;
    }
}

async function replyDaySummary(
    ctx: Context,
    co: CompanionRuntime,
    msg: MessageUpdate,
    recorded?: Awaited<ReturnType<VaultWriter["insertMessageToVault"]>>,
): Promise<void> {
    const day = recorded?.day ?? co.journal.dayAt(moment(msg.date * 1e3));
    await withThinking(ctx, THINKING.summary, () =>
        summarizeDay(co, day, recorded?.daily ? recorded.file : undefined),
    );
}

async function chatAnswer(ctx: Context, co: CompanionRuntime, said: string): Promise<void> {
    const mood = moodOf(co.cfg, said) || co.cfg.chat?.mood || "chat";
    // 语音模式：只发语音，念不出来才发文字
    if (co.cfg.chat?.voice) {
        await withThinking(
            ctx,
            THINKING[mood] || THINKING.chat,
            () => co.chat.chatReply(said),
            undefined,
            (h) => sendVoice(ctx, co, h, undefined, true),
        );
        return;
    }
    const voice = co.voice.voiceMode();
    const html = await withThinking(
        ctx,
        THINKING[mood] || THINKING.chat,
        () => co.chat.chatReply(said),
        voice === "button" ? (h) => co.voice.voiceButton(h) : undefined,
    );
    if (html && voice === "always") await sendVoice(ctx, co, html);
}

// 语音回复：合成要等十几秒到几十秒，这期间显示「正在录音」；念不出来就发一条不响的说明
// voiceOnly：语音模式，没有文字回复：语音下面挂「📝 看文字」，念不出来时把原文发出去
async function sendVoice(
    ctx: Context,
    co: CompanionRuntime,
    html: string,
    replyTo?: number,
    voiceOnly = false,
): Promise<void> {
    const recording = () => ctx.replyWithChatAction("record_voice").catch(() => {});
    void recording();
    const timer = window.setInterval(() => void recording(), 4000);
    try {
        const audio = await co.voice.speak(html);
        const chat = ctx.chat?.id;
        if (audio && chat)
            await postVoice(ctx.api.token, chat, audio, {
                replyTo,
                markup: voiceOnly ? co.voice.textButton(co.voice.keepText(html), false) : undefined,
            });
    } catch (err) {
        console.error("[telegram-companion] 语音回复", err);
        if (voiceOnly) await ctx.reply(html, { parse_mode: "HTML" }).catch(() => {});
        await ctx
            .reply(
                tr("🔇 没念出来：", "🔇 Couldn't read it out: ") +
                    String((err as Error)?.message || err).slice(0, 160),
                { disable_notification: true },
            )
            .catch(() => {});
    } finally {
        window.clearInterval(timer);
    }
}

// 作息口令：比较前去掉句尾的标点和语气（「去吃饭了！」「睡了～」）
const SLEEP_RE =
    /^(?:我?(?:去|要|准备|该)?睡(?:觉)?(?:了|去了|啦|咯)|睡觉|晚安|休息了|不干了|收工了?|困了睡了)$/;
const WAKE_RE = /^(?:我?起(?:床)?(?:了|啦)|起床|醒了|醒啦|早安|早)$/;
const MEAL_RE =
    /^我?(?:去|要去|准备|先去)?(?:吃(?:个|点)?(?:早|午|晚)?(?:饭|餐)|吃夜宵|开饭)(?:了|去了|啦|咯|去)?$/;
const WORKOUT_RE = /^我?(?:去|要去|先去)?(?:锻炼|健身|运动|跑步|打球|打篮球)(?:了|去了|啦|咯|去)?$/;
const NAP_RE = /^我?(?:去|先去)?(?:午睡|睡午觉|小睡|眯一?会儿?)(?:了|去了|啦|一下)?$/;
const BACK_RE =
    /^(?:我?回来了|吃完(?:饭)?了?|吃饱了|吃完啦|练完了|锻炼完了|跑完了|打完球了|运动完了|睡醒了|午睡醒了)$/;

export function setupMessageHandlers(
    bot: Bot,
    settings: TGInboxSettings,
    vaultWriter: VaultWriter,
    plugin: TGInbox,
) {
    const app = plugin.app;

    // 按钮：co| 开头的（画像建议、切模型）自己处理，其余的是「任务提醒」发来的消息上的按钮，交给它
    bot.on("callback_query:data", async (ctx) => {
        const data = String(ctx.callbackQuery.data);
        const [pre, act, id] = data.split("|");
        const mine = pre === "co";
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
                    text: tr(
                        "这条太久了，原文找不到了",
                        "That message is too old to show its text",
                    ),
                });
                return;
            }
            await ctx.answerCallbackQuery();
            const show = act === "vtxt";
            const at = ctx.callbackQuery.message?.message_id;
            if (show && html.length > 1000) {
                await ctx.reply(html, {
                    parse_mode: "HTML",
                    ...(at ? { reply_parameters: { message_id: at } } : {}),
                });
                return;
            }
            await ctx
                .editMessageCaption({
                    caption: show ? html : "",
                    parse_mode: "HTML",
                    reply_markup: co.voice.textButton(id, show),
                })
                .catch((e) => console.error("[telegram-companion] 语音文字", e));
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
            if (!r) return;
            await ctx.answerCallbackQuery({ text: r.toast || "" });
            if (r.edit)
                await ctx.editMessageText(r.edit, { parse_mode: "HTML", reply_markup: r.markup });
        } catch (err) {
            console.error("[telegram-companion] 按钮回调", err);
            await ctx.answerCallbackQuery({
                text:
                    tr("出错了：", "Something went wrong: ") +
                    String((err as Error).message || err).slice(0, 100),
            });
        }
    });

    bot.on(["message:text", "channel_post:text"], async (ctx) => {
        const msg = ctx.msg as MessageUpdate;
        let content = generateContentFromTemplate(msg, settings);

        const co = plugin.companion.on() ? plugin.companion : null;
        const naut = spiralPlugin(app); // 螺旋日程：没装就没有 ?、作息口令、吃饭暂停
        const nn = notifyPlugin(app); // 任务提醒：没装就没有健身、拖延、闪卡、周洞察
        // 自定义命令：「当成内置指令」的，换成那条指令的说法往下照常走
        const custom = matchCustom(settings.custom_commands, msg.text || "");
        const alias = custom?.cmd.kind === "alias" ? builtin(custom.cmd.target) : undefined;
        const said = alias ? alias.says : (msg.text || "").trim();
        const said0 = said.replace(/[!！。.~～…\s]+$/, "");
        const cmd = said.replace(/[!！。.~～?？\s]+$/, "");
        const at = moment(msg.date * 1e3);
        const chatWord = co ? chatTrigger(co.cfg.chatWords, said) : null; // 用进入对话模式的说法说的
        const dayCmd = SLEEP_RE.test(said0) ? "sleep" : WAKE_RE.test(said0) ? "wake" : null;
        const breakStart = MEAL_RE.test(said0)
            ? "吃饭"
            : WORKOUT_RE.test(said0)
              ? "锻炼"
              : NAP_RE.test(said0)
                ? "午睡"
                : null;
        const breakEnd =
            BACK_RE.test(said0) ||
            (said0 === "醒了" &&
                !!naut?.settings.breakState &&
                /睡|眯/.test(naut.settings.breakState.word));

        try {
            // ---- 自定义命令（任何模式下都生效）
            if (custom?.cmd.kind === "note") {
                if (!custom.rest) {
                    await ctx.reply(
                        tr(
                            `📌 后面跟上要记的内容：${custom.word} 内容`,
                            `📌 Put what to save after it: ${custom.word} text`,
                        ),
                    );
                    return;
                }
                const line = noteLine(custom.cmd.format, custom.rest, at);
                if (custom.cmd.path.trim())
                    await vaultWriter.appendToNote(custom.cmd.path.trim(), line);
                else await vaultWriter.insertMessageToVault(line, msg);
                await executePostAction(ctx, settings);
                return;
            }
            if (custom?.cmd.kind === "ask") {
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
                await withThinking(ctx, THINKING.chat, () => askWithJournal(co, ask));
                return;
            }

            // ---- 指令（任何模式下都生效）
            if (/^(?:帮助|怎么用|指令|\/help)$/.test(cmd)) {
                await ctx.reply(helpHtml(plugin), { parse_mode: "HTML" });
                return;
            }
            if (co) {
                const chatCmd = chatCommand(said);
                if (chatCmd === "voice") {
                    if (!co.cfg.voiceCommand.trim()) {
                        await ctx.reply(
                            tr(
                                "🎙 还没设配音命令：在 Obsidian 的插件设置「语音回复」里填好，再来开语音模式",
                                "🎙 No voice command yet: set one under Voice replies in the plugin settings, then try again",
                            ),
                        );
                        return;
                    }
                    const was = co.cfg.chat?.voice && co.chat.chatActive();
                    const c = await co.chat.chatStart("explicit");
                    c.voice = true;
                    co.saveSoon();
                    await ctx.reply(
                        was
                            ? tr("🎙 已经在语音模式啦，接着说～", "🎙 Already in voice mode, go on~")
                            : tr(
                                  "🎙 <b>进入语音模式</b>\n接下来你说的每句我都用语音回，对话不进日记。每条要等十几二十秒。\n💬 说「对话模式」改回文字\n🚪 说「退出」回到记录模式",
                                  "🎙 <b>Voice mode on</b>\nI'll answer everything you say with a voice message, and none of it goes into your notes. Each one takes a little while.\n💬 Send /chat to switch back to text\n🚪 Send /record to go back to record mode",
                              ),
                        { parse_mode: "HTML" },
                    );
                    return;
                }
                if (chatCmd === "enter" || chatWord === "whole") {
                    const wasVoice = !!(co.cfg.chat?.voice && co.chat.chatActive());
                    const was = co.chat.chatActive();
                    const c = await co.chat.chatStart("explicit");
                    c.voice = false;
                    co.saveSoon();
                    await ctx.reply(
                        wasVoice
                            ? tr("💬 改回文字啦，接着说～", "💬 Back to text, go on~")
                            : was === "explicit"
                              ? tr(
                                    "💬 已经在对话模式啦，接着说～",
                                    "💬 Already in chat mode, go on~",
                                )
                              : tr(
                                    "💬 <b>进入对话模式</b>\n接下来你说的每句我都会回，这些对话不进日记。\n📝 想顺手记一句，用「记 」开头\n🚪 说「退出」回到记录模式",
                                    "💬 <b>Chat mode on</b>\\nI'll answer everything you say from now on, and none of it goes into your notes.\\n🚪 Send /record to go back to record mode",
                                ),
                        { parse_mode: "HTML" },
                    );
                    return;
                }
                if (chatCmd === "exit") {
                    const c = await co.chat.chatEnd();
                    await ctx.reply(
                        c
                            ? tr(
                                  `📝 回到记录模式啦，接下来发什么我都记进日记 ${co.m}`,
                                  `📝 Back in record mode; everything you send goes into your daily note ${co.m}`,
                              )
                            : tr(
                                  "📝 现在就是记录模式，发什么我都记进日记",
                                  "📝 Already in record mode; everything you send goes into your daily note",
                              ),
                    );
                    return;
                }
                if (/^(?:模式|现在什么模式|\/mode)$/.test(cmd)) {
                    const a = co.chat.chatActive();
                    const chat = co.cfg.chat;
                    const left =
                        a === "auto" && chat
                            ? Math.max(
                                  1,
                                  Math.round(
                                      (chat.last + co.cfg.chatIdleMin * 60e3 - Date.now()) / 60e3,
                                  ),
                              )
                            : 0;
                    await ctx.reply(
                        a && chat?.voice
                            ? tr(
                                  "🎙 现在是<b>语音模式</b>，每句都用语音回；说「对话模式」改回文字，说「退出」回到记录模式",
                                  "🎙 <b>Voice mode</b>: every reply is a voice message. Send /chat for text again, /record to go back to record mode",
                              )
                            : a === "explicit"
                              ? tr(
                                    "💬 现在是<b>对话模式</b>（你自己开的），说「退出」回到记录模式",
                                    "💬 <b>Chat mode</b> (you started it). Send /record to go back to record mode",
                                )
                              : a === "auto"
                                ? tr(
                                      `💬 现在是<b>对话模式</b>（自动进入的），再过 ${left} 分钟不说话就回到记录模式；说「退出」马上回去`,
                                      `💬 <b>Chat mode</b> (started automatically). After ${left} more minutes of silence it goes back to record mode; send /record to go back now`,
                                  )
                                : tr(
                                      "📝 现在是<b>记录模式</b>，发什么我都记进日记；说「对话模式」开始聊",
                                      "📝 <b>Record mode</b>: everything you send goes into your daily note. Send /chat to start chatting",
                                  ),
                        { parse_mode: "HTML" },
                    );
                    return;
                }
                if (/^(?:人设|角色|换人设|切换人设|\/persona)$/.test(cmd)) {
                    const m = personaMessage(co);
                    await ctx.reply(m.text, { parse_mode: "HTML", reply_markup: m.markup });
                    return;
                }
                if (/^(?:模型|换模型|切换模型|\/model)$/.test(cmd)) {
                    const m = modelMessage(co.cfg);
                    await ctx.reply(m.text, { parse_mode: "HTML", reply_markup: m.markup });
                    return;
                }
                if (/^(?:更新画像|更新档案|更新一下你对我的了解|\/profile)$/.test(cmd)) {
                    await withThinking(ctx, THINKING.profile, async () => {
                        const r = await co.profile.profileUpdate({ manual: true });
                        if (!r.ok || co.cfg.weeklyRefresh?.delivery !== "sent")
                            return esc(r.msg ?? co.profile.profileStatus());
                        return null;
                    });
                    return;
                }
                if (/^(?:你了解我什么|你眼里的我|画像|我的画像|\/me)$/.test(cmd)) {
                    const recent = co.note.recentLines(await co.note.profileText());
                    const when = co.cfg.profileUpdatedAt
                        ? moment(co.cfg.profileUpdatedAt).format(tr("M月D日", "MMM D"))
                        : null;
                    const body = recent.length
                        ? tr(
                              `🪞 <b>我现在对你的了解</b>${when ? `（${when}更新）` : ""}\n\n${recent.map((x) => esc(x)).join("\n")}\n\n<i>更深的那部分在「陪伴档案」里；想让我现在重新看一遍，发「更新画像」</i>`,
                              `🪞 <b>What I know about you</b>${when ? ` (updated ${when})` : ""}\n\n${recent.map((x) => esc(x)).join("\n")}\n\n<i>The deeper part is in your profile note. Send /profile to have me go over it again now</i>`,
                          )
                        : tr(
                              "🪞 我还没整理过你的近况，发「更新画像」我现在就看一遍",
                              "🪞 I haven't gone over your recent days yet. Send /profile and I'll do it now",
                          );
                    await ctx.reply(
                        body +
                            "\n\n" +
                            esc(
                                tr("最近一次完整更新 ", "Last full refresh ") +
                                    co.profile.profileStatus(),
                            ),
                        { parse_mode: "HTML" },
                    );
                    return;
                }
            }

            // ---- 「任务提醒」的几样（装了才有）
            if (nn?.pushWorkout && /^(?:今天练什么|练什么|健身|\/train)$/.test(cmd)) {
                await nn.pushWorkout();
                return;
            }
            if (nn?.pushStale && /^(?:拖延|拖了什么|\/stale)$/.test(cmd)) {
                if (!(await nn.pushStale()))
                    await ctx.reply(
                        tr(
                            `👍 今天日记里没有拖了 ${nn.settings.staleDays} 天以上的事`,
                            `👍 Nothing in today's note has been put off for more than ${nn.settings.staleDays} days`,
                        ),
                    );
                return;
            }
            if (nn?.pushCards && /^(?:闪卡|卡片|复习|\/cards)$/.test(cmd)) {
                if (!(await nn.pushCards()))
                    await ctx.reply(
                        tr(
                            "🃏 现在没有到期的卡（或者 Anki 没开着，数不了）",
                            "🃏 No cards due right now (or Anki isn't open, so they can't be counted)",
                        ),
                    );
                return;
            }
            if (nn?.pushInsight && /^(?:周洞察|这周做了什么|本周|\/week)$/.test(cmd)) {
                await withThinking(ctx, THINKING.week, async () => {
                    await nn.pushInsight?.(true);
                    return null;
                });
                return;
            }

            // ---- 「螺旋日程」的几样（装了才有）：? 看今天、吃饭 / 锻炼 / 午睡暂停、起了 / 睡了记作息
            if (naut?.capacityText && /^(?:[?？]|\/now)$/.test(said)) {
                if (naut.telegramReport) {
                    const html = await naut.telegramReport(); // 图文版，前面带一张今天的螺旋图
                    const sent =
                        naut.tgSendWithSpiral &&
                        (await naut
                            .tgSendWithSpiral(settings.token, ctx.chat.id, html)
                            .catch(() => false));
                    if (!sent) await ctx.reply(html, { parse_mode: "HTML" });
                } else {
                    await ctx.reply(await naut.capacityText());
                }
                return;
            }
            if (naut?.tgBreakStart && breakStart) {
                const r = await naut.tgBreakStart(breakStart, msg.date * 1e3);
                const icon = breakStart === "吃饭" ? "🍚" : breakStart === "锻炼" ? "🏃" : "😴";
                if (r.already) {
                    const back = /饭/.test(r.b.word)
                        ? "吃完了"
                        : /睡/.test(r.b.word)
                          ? "醒了"
                          : "回来了";
                    await ctx.reply(
                        `${icon} 你还在${r.b.word}（${moment(r.b.since).format("HH:mm")} 起），回来了说「${back}」`,
                    );
                    return;
                }
                await vaultWriter.insertMessageToVault(
                    `- **${at.format("HH:mm")}** ${breakStart}`,
                    msg,
                );
                const b = r.b;
                const n = b.labels.length;
                const go =
                    breakStart === "吃饭"
                        ? "去吃吧，好好吃饭"
                        : breakStart === "锻炼"
                          ? "去吧，练完记得发我练了什么"
                          : "睡吧，定个闹钟";
                const back =
                    breakStart === "吃饭" ? "吃完了" : breakStart === "锻炼" ? "练完了" : "醒了";
                await ctx.reply(
                    `${icon} ${go}\n${n ? `⏸ 计时暂停，先停了 ${n} 件：${b.labels.join("、")}` : "⏸ 现在没有在做的事，直接去吧"}${b.focus ? "\n⏱ 专注也先停了，回来接着开" : ""}\n回来说「${back}」，我帮你切回去`,
                );
                return;
            }
            if (naut?.tgBreakEnd && breakEnd && naut.settings.breakState) {
                const r = await naut.tgBreakEnd(msg.date * 1e3);
                const icon = /饭|餐/.test(r.word)
                    ? "🍚"
                    : /锻炼|运动|跑|球/.test(r.word)
                      ? "🏃"
                      : "😴";
                const took =
                    r.mins >= 60
                        ? `${Math.floor(r.mins / 60)} 小时 ${r.mins % 60} 分钟`
                        : `${r.mins} 分钟`;
                const lines = [`${icon} 欢迎回来 · ${r.word} ${took}（${r.from}–${r.to}）`];
                if (r.labels.length) lines.push(`▶ 已切回 DOING：${r.labels.join("、")}`);
                if (r.focus) lines.push("⏱ 专注接着开了");
                if (r.word === "锻炼")
                    lines.push("💪 练了什么？发「DONE 引体向上 40 个」这样一句，健身看板就记上了");
                await ctx.reply(lines.join("\n"));
                return;
            }
            if (naut?.markDay && dayCmd) {
                if (dayCmd === "sleep" && naut.settings.breakState) {
                    naut.settings.breakState = null; // 吃着饭就睡了：不用再问回来没
                    await naut.saveData(naut.settings);
                }
                if (dayCmd === "sleep" && co?.cfg.chat) await co.chat.chatEnd(); // 收工也退出对话模式
                const recorded = await vaultWriter.insertMessageToVault(
                    `- **${at.format("HH:mm")}** ${said}`,
                    msg,
                );
                const receipt = await naut.markDay(dayCmd, msg.date * 1e3); // 先收掉工作时段，再改任务状态
                if (dayCmd === "sleep") await vaultWriter.pauseDoing(recorded.file);
                // 回执带上今天的螺旋图（起了看今天的安排，睡了看这一天怎么过的）
                const sent =
                    naut.tgSendWithSpiral &&
                    (await naut
                        .tgSendWithSpiral(settings.token, ctx.chat.id, receipt, { html: false })
                        .catch(() => false));
                if (!sent) await ctx.reply(receipt);
                if (dayCmd === "sleep" && co) await replyDaySummary(ctx, co, msg, recorded); // 收工：再来一条今天的小结
                return;
            }

            if (co) {
                // 没装螺旋日程时的「睡了」：记一行时间、退出对话模式、发小结
                if (dayCmd === "sleep") {
                    if (co.cfg.chat) await co.chat.chatEnd();
                    const recorded = await vaultWriter.insertMessageToVault(
                        `- **${at.format("HH:mm")}** ${said}`,
                        msg,
                    );
                    await executePostAction(ctx, settings);
                    await replyDaySummary(ctx, co, msg, recorded);
                    return;
                }
                if (/^(?:小结|今天做了什么|\/summary)$/.test(cmd)) {
                    await replyDaySummary(ctx, co, msg); // 不收工，只要小结
                    return;
                }

                // ---- 两种模式
                // 这些在任何模式下都当记录：「记 」开头、任务口令、带链接的；
                // 自动进入的对话里太长的（多半是贴过来的摘录），用进入对话的说法开头的除外
                const inChat = co.chat.chatActive();
                const noted = /^记[:：\s]/.test(said);
                const recordish =
                    noted ||
                    /^(?:done|doing|todo|later|now)\b/i.test(said) ||
                    /https?:\/\//.test(said) ||
                    (inChat !== "explicit" && said.length > 100 && chatWord !== "lead");
                if (noted) content = content.replace(/记[:：\s]+/, "");
                if (!recordish) {
                    if (inChat) {
                        await chatAnswer(ctx, co, said);
                        return;
                    }
                    // 记录模式：口癖马上回一句，不记进日记
                    const quick = await quickReply(co, said);
                    if (quick) {
                        if (quick.chat) await co.chat.chatStart("auto");
                        await ctx.reply(quick.html, { parse_mode: "HTML" });
                        return;
                    }
                    // 用进入对话的说法开头（「我想问你……」）、回复它的消息：自动进入对话模式
                    if (chatWord === "lead" || msg.reply_to_message?.from?.is_bot) {
                        await co.chat.chatStart("auto", moodOf(co.cfg, said) || "chat");
                        await chatAnswer(ctx, co, said);
                        return;
                    }
                }
            }
        } catch (err) {
            handleVaultError(ctx, err as Error, "handle the message");
            return;
        }

        try {
            await vaultWriter.insertMessageToVault(content, msg);
            await executePostAction(ctx, settings);
        } catch (err) {
            handleVaultError(ctx, err as Error, "insert text message to vault");
        }
    });

    bot.on(["message:media", "channel_post:media"], async (ctx) => {
        const msg = ctx.msg as MessageUpdate;
        let mediaEmbed = "";

        if (settings.download_media) {
            const file = await ctx.getFile();
            const filename_ext = generateFilename(msg, file);
            const url = getFileUrl(file, bot.token);

            console.debug(`Attempting to download media: ${filename_ext} from ${url}`);
            const downloadResult = await downloadAndSaveFile(
                vaultWriter.getVault(),
                url,
                filename_ext,
                settings.download_dir,
            );

            if (downloadResult) {
                mediaEmbed = embedFor(filename_ext, msg, settings.image_scale);
            } else {
                console.error(`Failed to download media. File: ${filename_ext}, URL: ${url}`);
                await ctx.reply(`Failed to download media. File: ${filename_ext}, URL: ${url}`);
            }
        }

        // The template can place the embed itself via {{media}} (kept unescaped),
        // so frontmatter authored in the template stays at the top of the note.
        let content = generateContentFromTemplate(msg, settings, mediaEmbed);

        // Backward-compat: if the template doesn't reference {{media}}, fall back to
        // the legacy behavior of prepending the embed.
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
    });
}
