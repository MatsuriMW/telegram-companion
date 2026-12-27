import type { CallbackResult } from "../routing/dispatch-companion-callback";
import { esc } from "../../platform/telegram-html";
import { tr } from "../../localization/select-interface-language";
import type { InlineKeyboard } from "../delivery/send-owner-message";
import type { PersonaNote } from "../../chat/persona-note";
import type { CompanionSettings } from "../../settings/companion-settings";
import type { CompanionRuntimeState } from "../../settings/companion-runtime-state";

export function personaMessage({
    cfg,
    persona,
}: {
    cfg: CompanionSettings;
    persona: PersonaNote;
}): { text: string; markup: InlineKeyboard } {
    const files = persona.personaFiles();
    const cur = persona.personaFile();
    const rows: InlineKeyboard["inline_keyboard"] = files.slice(0, 20).map((f, i) => [
        {
            text: (cur?.path === f.path ? "✅ " : "") + f.basename,
            callback_data: `co|persona|${i}`,
        },
    ]);
    rows.push([
        {
            text:
                (cur ? "" : "✅ ") +
                tr("默认（爱你、关心你的那个人）", "Default (the one who cares about you)"),
            callback_data: "co|persona|off",
        },
    ]);
    const now = cur
        ? `「${esc(cur.basename)}」`
        : tr("默认的那个爱你、关心你的人", "the default one who cares about you");
    const hint = files.length
        ? tr(
              "点下面的按钮切换；角色怎么说话，写在对应的笔记里",
              "Tap a button to switch; how each character talks is written in its note",
          )
        : tr(
              `还没有人设笔记：在 Obsidian 的插件设置里点「新建模板」，或者把「人设笔记」填成一篇笔记 / 一个文件夹（现在填的是 ${esc(cfg.personaPath)}）`,
              `No persona note yet: press “New template” in the plugin settings in Obsidian, or point “Persona note” at a note or a folder (now: ${esc(cfg.personaPath)})`,
          );
    return {
        text: tr(
            `🎭 <b>现在的人设</b>\n${now}\n\n<i>${hint}</i>`,
            `🎭 <b>Current persona</b>\n${now}\n\n<i>${hint}</i>`,
        ),
        markup: { inline_keyboard: rows },
    };
}
export async function selectPersona(
    ctx: {
        cfg: CompanionSettings;
        state: CompanionRuntimeState;
        persona: PersonaNote;
        save: () => Promise<void>;
        saveState: () => Promise<void>;
    },
    id: string,
): Promise<CallbackResult> {
    const c = ctx.cfg;
    if (id === "off") {
        c.personaOn = false;
    } else {
        const f = /^(?:\d|1\d)$/.test(id) ? ctx.persona.personaFiles()[Number(id)] : undefined;
        if (!f) return { toast: tr("这篇人设找不到了", "That persona note is gone") };
        c.personaOn = true;
        c.personaActive = f.path;
    }
    // 换了角色：这段对话的上下文和「说过的话」不带过去
    if (ctx.state.chat) ctx.state.chat.history = [];
    ctx.state.said = [];
    await Promise.all([ctx.save(), ctx.saveState()]);
    const m = personaMessage(ctx);
    const cur = ctx.persona.personaFile();
    const chk = await ctx.persona.personaCheck();
    return {
        toast: chk.blocked
            ? tr(
                  `「${chk.name}」写了未成年设定，不会用它，回你的还是默认的那个人`,
                  `“${chk.name}” describes a minor, so it won't be used; the default keeps answering`,
              )
            : cur
              ? tr(`现在是「${cur.basename}」`, `Now: “${cur.basename}”`)
              : tr("已关掉人设", "Persona off"),
        edit: m.text,
        markup: m.markup,
    };
}
