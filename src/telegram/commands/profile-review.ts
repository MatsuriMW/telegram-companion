import { tr } from "../../localization/select-interface-language";
import { esc } from "../delivery/format-telegram-html";
import type { InlineKeyboard } from "../delivery/send-owner-message";
import type { SuggestionSet } from "../../profile/profile-suggestions";

export function profileMessage(ps: SuggestionSet): { text: string; markup: InlineKeyboard | null } {
    const E = (x: string) => esc(x);
    const lines =
        ps.kind === "inc"
            ? [tr("🧩 <b>刚才聊的，我记了一下</b>", "🧩 <b>I noted a few things from our chat</b>")]
            : [
                  tr(
                      `🔄 <b>${ps.kind === "manual" ? "更新好了" : "这周"}，我对你的了解更新了一下</b>`,
                      `🔄 <b>${ps.kind === "manual" ? "Done" : "This week"}: I updated what I know about you</b>`,
                  ),
              ];
    if (ps.lines && ps.lines.length) lines.push("", ...ps.lines.map(E));
    if (ps.items.length) {
        const ask =
            ps.kind === "inc"
                ? tr("听起来是你长期的特点", "Sounds like something lasting about you")
                : tr("这周看到的新特点", "Something new I noticed this week");
        lines.push(
            "",
            tr(
                `💡 <b>${ask}，要不要记进你的档案？</b>（点 ✅ 才会写进去）`,
                `💡 <b>${ask}. Add it to your profile?</b> (only written if you tap ✅)`,
            ),
        );
        ps.items.forEach((x, i) =>
            lines.push(`${ps.done[x.id] || `${i + 1}️⃣`} <i>${E(x.section)}</i>：${E(x.text)}`),
        );
    }
    lines.push(
        "",
        ps.kind === "inc"
            ? tr(
                  "<i>记在「陪伴档案」的近况里；不对就直接改那篇笔记</i>",
                  "<i>Written to “Recently” in your profile note; if it's wrong, just edit the note</i>",
              )
            : tr(
                  "<i>想改哪里，直接改「陪伴档案」那篇笔记</i>",
                  "<i>To change anything, edit your profile note</i>",
              ),
    );
    const kb = ps.items
        .filter((x) => !ps.done[x.id])
        .map((x) => {
            const n = ps.items.indexOf(x) + 1;
            return [
                {
                    text: tr(`✅ 记进档案 ${n}`, `✅ Add ${n}`),
                    callback_data: `co|pok|${x.id}`,
                },
                { text: tr(`❌ 不要 ${n}`, `❌ Skip ${n}`), callback_data: `co|pno|${x.id}` },
            ];
        });
    return { text: lines.join("\n"), markup: kb.length ? { inline_keyboard: kb } : null };
}
