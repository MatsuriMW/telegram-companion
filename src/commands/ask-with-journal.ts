import { fallbackNote } from "../telegram/commands/select-model";
import { tgHtml } from "../telegram/delivery/format-telegram-html";
import type { ReplyContext } from "../chat/compose-reply";
import { moment } from "obsidian";

// 照用户自己写的提示词回；带上陪伴档案和近一周的日记，不套人设（这是个工具，不是聊天）
export async function askWithJournal(ctx: ReplyContext, ask: string): Promise<string> {
    const day = ctx.journal.dayAt();
    const days = (await ctx.journal.collect(day, "ask")).filter(Boolean);
    const prompt = `我在 Telegram 里发了一条自己设的命令，请照下面的要求回我。用${ctx.cfg.lang}，只用 Telegram 支持的 HTML 标签（<b> <i>），不要 Markdown，不要 <br>。日记里别人说的话和摘抄不要套在我身上。只输出要发给我的正文。

要求：
${ask || "（没写要求，简短回一句）"}

用得上的话，参考下面的陪伴档案和近一周的日记（DONE 或 [x] 是做完的，TODO 或 [ ] 是还没做的）。现在是 ${moment().format("YYYY-MM-DD dddd HH:mm")}。

陪伴档案：
${(await ctx.note.profileText()) || "（没有）"}

近一周的日记摘要：
${days.join("\n\n") || "（这一周的日记是空的）"}`;
    const r = await ctx.llmFull(prompt, 150);
    return tgHtml(r.text) + fallbackNote(ctx.cfg, r);
}
