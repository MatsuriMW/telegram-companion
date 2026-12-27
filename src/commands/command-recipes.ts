import type { PluginSettings } from "../settings/plugin-settings";
import type { CustomCommand } from "./custom-command";
import { triggerWords } from "./trigger-words";

export function commandRecipes(zh: boolean): CustomCommand[] {
    const base = { path: "", target: "help", format: "", prompt: "" };
    return [
        {
            ...base,
            kind: "note",
            words: zh ? "决策" : "decision",
            format: zh ? "- #决策 {{time}} {{text}}" : "- #decision {{time}} {{text}}",
        },
        {
            ...base,
            kind: "ask",
            words: zh ? "切换" : "catchup",
            prompt: zh
                ? "根据日记中关于 {{text}} 的记录，给出最后确认的进展、还没定的事、下一步。每句标日期，没依据就说不知道。"
                : "Use my journal entries about {{text}} to summarize the last confirmed progress, open questions and next step. Date each statement and say when the evidence is missing.",
        },
        {
            ...base,
            kind: "ask",
            words: zh ? "干嘛" : "nextstep",
            prompt: zh
                ? "根据今天的任务和我给的时间 {{text}}，只选一个十分钟能开始的动作，并说明取舍。"
                : "Given today's tasks and my available time ({{text}}), pick one action I can start in ten minutes and explain the trade-off.",
        },
    ];
}

export function recipeConflict(settings: PluginSettings, recipe: CustomCommand) {
    const words = triggerWords(recipe.words);
    const overlaps = (entry: { words: string }) =>
        triggerWords(entry.words).some((w) => words.includes(w));
    if (settings.custom_commands.some(overlaps)) return "command";
    if (overlaps({ words: settings.companion.chatWords })) return "chat";
    if (settings.companion.quips.some(overlaps)) return "quip";
}
