import {
    setBackend,
    backendChoices,
    backendLabel,
    fallbackBackend,
    backendShort,
} from "../../models/model-backends";
import type { CallbackResult } from "../routing/dispatch-companion-callback";
import type { InlineKeyboard } from "../delivery/send-owner-message";
import { tr } from "../../localization/select-interface-language";
import { esc } from "../delivery/format-telegram-html";
import type { ModelReply } from "../../models/run-with-fallback";
import type { CompanionSettings } from "../../settings/companion-settings";

/** 这次是备用后端回的话，回复末尾注明一句。 */
export function fallbackNote(cfg: CompanionSettings, r: ModelReply): string {
    if (!r.fellBack) return "";
    const from = esc(backendShort(cfg, r.fellBack.from));
    const to = esc(backendShort(cfg, r.backend));
    const why = esc(r.fellBack.why.replace(/\s+/g, " ").slice(0, 60));
    return tr(
        `\n<i>（${from}没连上：${why}。这次是 ${to} 回的）</i>`,
        `\n<i>(${from} failed: ${why}. ${to} answered this time)</i>`,
    );
}
export function fallbackLabel(cfg: CompanionSettings): string | null {
    const b = fallbackBackend(cfg);
    return b ? backendLabel(cfg, b) : null;
}
export function modelMessage(cfg: CompanionSettings): { text: string; markup: InlineKeyboard } {
    const ch = backendChoices(cfg);
    const fb = fallbackLabel(cfg);
    const rows: InlineKeyboard["inline_keyboard"] = [];
    for (let i = 0; i < ch.length; i += 2) {
        rows.push(
            ch.slice(i, i + 2).map((x) => ({
                text: (x.on ? "✅ " : "") + x.label,
                callback_data: `co|model|${x.id}`,
            })),
        );
    }
    return {
        text: tr(
            `🧠 <b>现在用的模型</b>\n${esc(backendLabel(cfg))}${fb ? `\n🛟 备用：${esc(fb)}` : ""}\n\n<i>点下面的按钮切换；Anthropic API 和 OpenAI 兼容接口要先在 Obsidian 的插件设置里填好 key 和模型名才会出现</i>`,
            `🧠 <b>Current model</b>\n${esc(backendLabel(cfg))}${fb ? `\n🛟 Fallback: ${esc(fb)}` : ""}\n\n<i>Tap a button to switch. Anthropic API and OpenAI-compatible only show up once their key and model are filled in in the plugin settings in Obsidian</i>`,
        ),
        markup: { inline_keyboard: rows },
    };
}
export async function selectModel(
    {
        cfg: c,
        modelChanged,
        save,
    }: { cfg: CompanionSettings; modelChanged: () => void; save: () => Promise<void> },
    id: string,
): Promise<CallbackResult> {
    if (!setBackend(c, id)) return { toast: tr("没有这个后端", "No such backend") };
    modelChanged();
    await save();
    const m = modelMessage(c);
    return {
        toast: tr(`已切到 ${backendLabel(c)}`, `Switched to ${backendLabel(c)}`),
        edit: m.text,
        markup: m.markup,
    };
}
