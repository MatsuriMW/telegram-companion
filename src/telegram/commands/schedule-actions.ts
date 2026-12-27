import { replyDaySummary } from "../delivery/reply-to-chat";
import { replySafeHtml } from "../delivery/send-safe-html";
import type { TextAction } from "../routing/choose-text-action";
import type { SpiralPlugin } from "../../integrations/nautilus-spiral";
import type { PluginSettings } from "../../settings/plugin-settings";
import type { VaultWriter } from "../../capture/save-message";
import type { MessageUpdate } from "../inbound-message";
import type { CompanionRuntime } from "../../plugin/companion-runtime";
import { moment } from "obsidian";
import type { Context } from "grammy";

export async function executeSchedule(
    ctx: Context,
    naut: SpiralPlugin,
    co: CompanionRuntime | null,
    settings: PluginSettings,
    vaultWriter: VaultWriter,
    action: Extract<TextAction, { kind: "schedule" }>,
) {
    const msg = ctx.msg as MessageUpdate;
    const at = moment(msg.date * 1e3);
    switch (action.command) {
        case "capacity": {
            if (naut.telegramReport) {
                const html = await naut.telegramReport(); // 图文版，前面带一张今天的螺旋图
                const sent =
                    naut.tgSendWithSpiral &&
                    (await naut
                        .tgSendWithSpiral(settings.token, msg.chat.id, html)
                        .catch(() => false));
                if (!sent) await replySafeHtml(ctx, html);
            } else {
                await ctx.reply(await naut.capacityText!());
            }
            return;
        }
        case "pause": {
            const { breakStart } = action;
            const r = await naut.tgBreakStart!(breakStart, msg.date * 1e3);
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
        case "resume": {
            const r = await naut.tgBreakEnd!(msg.date * 1e3);
            const icon = /饭|餐/.test(r.word) ? "🍚" : /锻炼|运动|跑|球/.test(r.word) ? "🏃" : "😴";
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
        case "mark": {
            const { dayCmd, said } = action;
            if (dayCmd === "sleep" && naut.settings.breakState) {
                naut.settings.breakState = null; // 吃着饭就睡了：不用再问回来没
                await naut.saveData(naut.settings);
            }
            if (dayCmd === "sleep" && co?.state.chat) await co.chat.chatEnd(); // 收工也退出对话模式
            const recorded = await vaultWriter.insertMessageToVault(
                `- **${at.format("HH:mm")}** ${said}`,
                msg,
            );
            const receipt = await naut.markDay!(dayCmd, msg.date * 1e3); // 先收掉工作时段，再改任务状态
            if (dayCmd === "sleep") await vaultWriter.pauseDoing(recorded.file);
            // 回执带上今天的螺旋图（起了看今天的安排，睡了看这一天怎么过的）
            const sent =
                naut.tgSendWithSpiral &&
                (await naut
                    .tgSendWithSpiral(settings.token, msg.chat.id, receipt, { html: false })
                    .catch(() => false));
            if (!sent) await ctx.reply(receipt);
            if (dayCmd === "sleep" && co) await replyDaySummary(ctx, co, msg, recorded); // 收工：再来一条今天的小结
            return;
        }
    }
}
