import { tr } from "../../localization/select-interface-language";
import { replySafeHtml } from "./send-safe-html";
import type { Context } from "grammy";
import type { InlineKeyboardMarkup } from "grammy/types";

// 要等一会儿的回复（读日记、调模型）：先马上回一条「收到，在想……」，每隔几秒换一句进度，
// 写好后删掉这条提示、把正式回复作为新消息发出（新消息才会在手机上响，光编辑原消息不会提醒）
export function thinkingStages(kind: string): string[] {
    const table: Record<string, () => string[]> = {
        low: () => [
            tr("🫂 收到了，我在……", "🫂 Got it, I'm here…"),
            tr("📖 在看你这几天的日记……", "📖 Reading your last few days…"),
            tr("✍️ 想想怎么跟你说……", "✍️ Thinking how to put it…"),
        ],
        happy: () => [
            tr("✨ 收到！……", "✨ Got it!…"),
            tr("📖 看看你最近都干了啥……", "📖 Looking at what you've been up to…"),
            tr("✍️ 马上……", "✍️ One moment…"),
        ],
        chat: () => [
            tr("💭 收到，在想……", "💭 Got it, thinking…"),
            tr("📖 翻了翻你最近的日记……", "📖 Flipping through your recent notes…"),
            tr("✍️ 在组织语言……", "✍️ Finding the words…"),
        ],
        summary: () => [
            tr("🌙 收到，在整理今天……", "🌙 Got it, going over today…"),
            tr("📖 在读今天的日记……", "📖 Reading today's note…"),
            tr("✍️ 在写小结……", "✍️ Writing the summary…"),
            tr("🫶 快好了……", "🫶 Almost there…"),
        ],
        profile: () => [
            tr("🔄 收到，在重新认识你……", "🔄 Got it, getting to know you again…"),
            tr("📖 在读这周的日记……", "📖 Reading this week's notes…"),
            tr("🧩 在整理近况……", "🧩 Sorting out what's new…"),
            tr("🫶 快好了……", "🫶 Almost there…"),
        ],
        week: () => [
            tr("🧭 收到，在翻这一周……", "🧭 Got it, going through the week…"),
            tr("📖 一天一天读日记……", "📖 Reading day by day…"),
            tr("🧩 在归类这周做的事……", "🧩 Grouping what you did…"),
            tr("✍️ 在写周洞察……", "✍️ Writing the weekly review…"),
            tr("🫶 快好了，再等等……", "🫶 Almost there, hang on…"),
        ],
    };
    return Object.prototype.hasOwnProperty.call(table, kind) ? table[kind]() : table.chat();
}

export class ReplyProgress {
    private active = new Set<() => void>();
    private disposed = false;

    get closed() {
        return this.disposed;
    }

    start(tick: () => void, onDispose?: () => void) {
        let id = this.disposed ? undefined : window.setInterval(tick, 4000);
        const pause = () => {
            if (id !== undefined) window.clearInterval(id);
            id = undefined;
        };
        const cancel = () => {
            pause();
            onDispose?.();
        };
        if (this.disposed) cancel();
        else this.active.add(cancel);
        return {
            pause,
            finish: () => {
                pause();
                this.active.delete(cancel);
            },
        };
    }
    dispose() {
        this.disposed = true;
        for (const cancel of this.active) cancel();
        this.active.clear();
    }
    // 返回发出去的回复（没发出去就是 null）；markupFor 给回复配按钮
    async withThinking(
        ctx: Context,
        stages: string[],
        work: () => Promise<string | null>,
        markupFor?: (html: string) => InlineKeyboardMarkup,
        deliver?: (html: string) => Promise<void>,
    ): Promise<string | null> {
        let ph: { chat: { id: number }; message_id: number } | null = null;
        let i = 0;
        if (this.disposed) return null;
        try {
            ph = await ctx.reply(stages[0], { disable_notification: true });
        } catch {
            /* 发不出提示也照样往下做 */
        }
        const progress = this.start(
            () => {
                if (this.disposed) return null;
                ctx.replyWithChatAction("typing").catch(() => {});
                if (ph && i < stages.length - 1) {
                    i++;
                    ctx.api.editMessageText(ph.chat.id, ph.message_id, stages[i]).catch(() => {});
                }
            },
            () => {
                if (ph) void ctx.api.deleteMessage(ph.chat.id, ph.message_id).catch(() => {});
            },
        );
        if (this.disposed) return null;
        try {
            ctx.replyWithChatAction("typing").catch(() => {});
            const html = await work();
            progress.pause();
            if (this.disposed) return null;
            // 换一种发法（语音模式）：提示先改成「在录」，发完再删
            if (html && deliver) {
                if (ph)
                    await ctx.api
                        .editMessageText(ph.chat.id, ph.message_id, tr("🎙 在录……", "🎙 Recording…"))
                        .catch(() => {});
                if (this.disposed) return null;
                await deliver(html);
            }
            if (this.disposed) return null;
            if (ph) await ctx.api.deleteMessage(ph.chat.id, ph.message_id).catch(() => {});
            if (html && !deliver && !this.disposed)
                await replySafeHtml(
                    ctx,
                    html,
                    markupFor ? { reply_markup: markupFor(html) } : undefined,
                );
            return html;
        } catch {
            if (this.disposed) return null;
            const msg = tr(
                "😵 刚才卡住了，没写出来。\n再发一次试试？",
                "😵 I got stuck and couldn't finish.\nTry sending it again.",
            );
            if (ph) await ctx.api.editMessageText(ph.chat.id, ph.message_id, msg).catch(() => {});
            else await ctx.reply(msg).catch(() => {});
            return null;
        } finally {
            progress.finish();
        }
    }
}
