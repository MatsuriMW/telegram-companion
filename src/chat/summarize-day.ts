import { esc } from "../platform/telegram-html";
import { markdownToTelegramHtml } from "../channels/render-telegram-message";
import { tr } from "../localization/select-interface-language";
import { fallbackNote } from "../models/run-with-fallback";
import { PERSONA_RED_LINES } from "./persona-safety";
import type { JournalDate } from "../journal/collect-journal-context";
import type { ReplyContext } from "./compose-reply";
import type { TFile } from "obsidian";

export async function summarizeDay(
    ctx: ReplyContext,
    day: JournalDate = ctx.journal.dayAt(),
    recordedFile?: TFile,
): Promise<string> {
    const [txt] = await ctx.journal.collect(day, "day", recordedFile);
    const bridge = ctx.summaryBridgeContext
        ? await ctx.summaryBridgeContext(day, recordedFile).catch(() => "")
        : "";
    const stats = (await ctx.journal.extraFacts(day, "day")).join("\n");
    const profile = await ctx.note.profileText();
    const persona = await ctx.persona.personaText();
    const prompt = `我刚说今天收工了。下面是我今天（${day.format("YYYY-MM-DD dddd")}）的日记摘要：DONE 或 [x] 是做完的，TODO 或 [ ] 是还没做的，FAILED 是没做成的。
${stats ? `\n今天的统计：\n${stats}\n` : ""}${bridge ? `\n补充的日程与 Agent 产出（来自螺旋日程 / Agent Deck）：\n${bridge}\n` : ""}
请写一条收工小结，用${ctx.cfg.lang}，只用轻量 Markdown（**粗体**、*斜体*、\`代码\`），不要用 HTML 标签，不要 <br>。多用 emoji。结构：
🌙 第一行加粗，一句话说今天是怎样的一天
✅ 今天做成了什么：按事情归类，3～7 条，每条一行，写具体，能看出价值的点一下
⏭ 明天先做哪一件：从没做完的里挑最重要的一件，给一个 10 分钟就能开始的第一步
💬 最后 3～4 句给我的话，按下面陪伴档案里「回我的时候」的要求写（档案里没写的话：不要鸡汤、不要空洞夸奖、不要感叹号堆砌；用今天日记里的具体事实说明我做得不错、我的能力在哪；没做完的事要说成是计划或系统的问题，不是我这个人的问题；语气像一个很爱我、很懂我、理性又温柔的人。最后一句可以让我安心去睡）。日记里别人说的话和摘抄不要套在我身上。
全文 18 行以内。只输出正文。

陪伴档案：
${profile || "（没有）"}

今天的日记摘要：
${txt || "（今天日记里几乎没写东西）"}${persona ? `\n\n最后那几句给我的话，用下面这个角色的口吻写（其它部分照常），守住红线：\n${PERSONA_RED_LINES}\n\n【人设】\n${persona}` : ""}`;
    try {
        const r = await ctx.llmFull(prompt, 150);
        return markdownToTelegramHtml(r.text) + fallbackNote(ctx.cfg, r);
    } catch {
        console.error("[telegram-companion] 收工小结");
        // 兜底：不靠模型，列出今天做完的
        const done = txt
            .split("\n")
            .filter((l) => /^-\s+(?:DONE|\[x\])\s/i.test(l))
            .map((l) =>
                l.replace(/^-\s+(?:DONE|\[x\])\s+(\d{1,2}:\d{2}(?:-\d{1,2}:\d{2})?\s+)?/i, ""),
            )
            .slice(0, 10);
        const list = done.length
            ? tr(`✅ 做完了 ${done.length} 件：\n`, `✅ ${done.length} done:\n`) +
              done.map((x) => `▫️ ${esc(x.slice(0, 40))}`).join("\n")
            : tr("今天记下的不多，也没关系。", "Not much written down today, and that's fine.");
        return tr(
            `🌙 <b>今天收工了</b>\n${list}\n\n💬 今天做完的每一件都是真的。剩下的明天接着来，你的节奏没问题。好好睡。\n<i>（模型没连上）</i>`,
            `🌙 <b>Done for today</b>\n${list}\n\n💬 Everything you finished today is real. The rest can wait for tomorrow; your pace is fine. Sleep well.\n<i>(The model could not be reached)</i>`,
        );
    }
}
