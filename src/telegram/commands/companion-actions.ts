import { thinkingStages } from "../delivery/show-progress";
import type { TextAction } from "../routing/choose-text-action";
import { esc } from "../../platform/telegram-html";
import { modelMessage } from "./select-model";
import { personaMessage } from "./select-persona";
import type { CompanionRuntime } from "../../plugin/companion-runtime";
import { tr } from "../../localization/select-interface-language";
import { moment } from "obsidian";
import type { Context } from "grammy";

export async function executeCompanionCommand(
    ctx: Context,
    co: CompanionRuntime,
    command: Extract<TextAction, { kind: "companion" }>["command"],
) {
    switch (command) {
        case "voice": {
            if (!co.cfg.voiceCommand.trim()) {
                await ctx.reply(
                    tr(
                        "🎙 还没设配音命令：在 Obsidian 的插件设置「语音回复」里填好，再来开语音模式",
                        "🎙 No voice command yet: set one under Voice replies in the plugin settings, then try again",
                    ),
                );
                return;
            }
            const was = co.state.chat?.voice && co.chat.chatActive();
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
        case "enter": {
            const wasVoice = !!(co.state.chat?.voice && co.chat.chatActive());
            const was = co.chat.chatActive();
            const c = await co.chat.chatStart("explicit");
            c.voice = false;
            co.saveSoon();
            await ctx.reply(
                wasVoice
                    ? tr("💬 改回文字啦，接着说～", "💬 Back to text, go on~")
                    : was === "explicit"
                      ? tr("💬 已经在对话模式啦，接着说～", "💬 Already in chat mode, go on~")
                      : tr(
                            "💬 <b>进入对话模式</b>\n接下来你说的每句我都会回，这些对话不进日记。\n📝 想顺手记一句，用「记 」开头\n🚪 说「退出」回到记录模式",
                            "💬 <b>Chat mode on</b>\nI'll answer everything you say from now on, and none of it goes into your notes.\n🚪 Send /record to go back to record mode",
                        ),
                { parse_mode: "HTML" },
            );
            return;
        }
        case "exit": {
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
        case "mode": {
            const a = co.chat.chatActive();
            const chat = co.state.chat;
            const left =
                a === "auto" && chat
                    ? Math.max(
                          1,
                          Math.round((chat.last + co.cfg.chatIdleMin * 60e3 - Date.now()) / 60e3),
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
        case "persona": {
            const m = personaMessage(co);
            await ctx.reply(m.text, { parse_mode: "HTML", reply_markup: m.markup });
            return;
        }
        case "model": {
            const m = modelMessage(co.cfg);
            await ctx.reply(m.text, { parse_mode: "HTML", reply_markup: m.markup });
            return;
        }
        case "refresh": {
            await co.progress.withThinking(ctx, thinkingStages("profile"), async () => {
                const r = await co.profile.profileUpdate({ manual: true });
                if (!r.ok || co.state.weeklyRefresh?.delivery !== "sent")
                    return esc(r.msg ?? co.profile.profileStatus());
                return null;
            });
            return;
        }
        case "profile": {
            const recent = co.note.recentLines(await co.note.profileText());
            const when = co.state.profileUpdatedAt
                ? moment(co.state.profileUpdatedAt).format(tr("M月D日", "MMM D"))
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
                    esc(tr("最近一次完整更新 ", "Last full refresh ") + co.profile.profileStatus()),
                { parse_mode: "HTML" },
            );
            return;
        }
    }
}
