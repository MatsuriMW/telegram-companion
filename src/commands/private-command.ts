import type { PluginSettings } from "../settings/plugin-settings";
import { triggerWords } from "./trigger-words";

export const privateCommands = ["recall", "assess", "reviewweek", "reed", "pending"] as const;
export type PrivateCommand = (typeof privateCommands)[number];

export function privateCommand(text: string) {
    const match = /^\/([a-z0-9_]+)(?:@([a-z0-9_]+))?/i.exec(text.trim());
    const command = privateCommands.find((k) => k === match?.[1].toLowerCase());
    if (!command || !match) return null;
    return {
        command,
        mention: match[2]?.toLowerCase(),
        argument: text
            .trim()
            .slice(match[0].length)
            .replace(/^[\s:：]+/, ""),
    };
}

export function conflicts(settings: PluginSettings, name: PrivateCommand) {
    return settings.custom_commands.some((c) =>
        triggerWords(c.words).some((w) => privateCommand(w)?.command === name),
    );
}

export function enabled(settings: PluginSettings, name: PrivateCommand) {
    const tools = settings.privateTools;
    if (!tools?.userId || conflicts(settings, name)) return false;
    switch (name) {
        case "recall":
            return tools.journal || !!tools.agentDeck || !!tools.nowledge;
        case "assess":
            return tools.assess;
        case "reviewweek":
            return tools.weekly && tools.journal;
        case "reed":
            return !!tools.reed;
        case "pending":
            return !!tools.pending;
    }
}
