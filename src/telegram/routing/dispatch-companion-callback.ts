import { tr } from "../../localization/select-interface-language";
import { selectModel } from "../commands/select-model";
import { selectPersona } from "../commands/select-persona";
import type { CompanionRuntime } from "../../plugin/companion-runtime";
import type { InlineKeyboard } from "../delivery/send-owner-message";

export interface CallbackResult {
    toast: string;
    edit?: string;
    markup?: InlineKeyboard;
}
export async function dispatchCompanionCallback(
    co: CompanionRuntime,
    act: string,
    id: string,
): Promise<CallbackResult> {
    if (act === "persona") return selectPersona(co, id);
    if (act === "model") return selectModel(co, id);
    if (act !== "pok" && act !== "pno") return { toast: tr("未知操作", "Unknown action") };
    return co.profile.review(act, id);
}
