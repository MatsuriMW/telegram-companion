import type { PluginSettings } from "../settings/plugin-settings";
import { triggerWords } from "./trigger-words";

export const privateCommands = ["wait", "brief", "recall", "assess"] as const;
export type PrivateCommand = (typeof privateCommands)[number];

export interface PrivateCommandRequest {
    command: PrivateCommand;
    mention?: string;
    argument: string;
}

export interface PrivateSourceFlags {
    agentDeckLive?: boolean;
    spiralLive?: boolean;
}

export function extractProjectMention(argument: string): { project: string; rest: string } {
    const trimmed = argument.trim();
    const match = /^@([^\s]+)(?:\s+([\s\S]*))?$/.exec(trimmed);
    if (!match) return { project: "", rest: trimmed };
    return {
        project: match[1].trim(),
        rest: (match[2] ?? "").trim(),
    };
}

export function privateCommand(text: string): PrivateCommandRequest | null {
    const trimmed = text.trim();
    const match = /^\/([a-z0-9_]+)(?:@([a-z0-9_]+))?/i.exec(trimmed);
    const command = privateCommands.find((k) => k === match?.[1].toLowerCase());
    if (!command || !match) return null;
    return {
        command,
        mention: match[2]?.toLowerCase(),
        argument: trimmed.slice(match[0].length).replace(/^[\s:：]+/, ""),
    };
}

export function conflicts(settings: PluginSettings, name: PrivateCommand): boolean {
    return settings.custom_commands.some((c) =>
        triggerWords(c.words).some((w) => privateCommand(w)?.command === name),
    );
}

export function enabled(
    settings: PluginSettings,
    name: PrivateCommand,
    sources?: PrivateSourceFlags,
): boolean {
    const tools = settings.privateTools;
    if (!tools?.userId || conflicts(settings, name)) return false;
    const deckLive = !!sources?.agentDeckLive && !!settings.contextBridge?.agentDeck;
    const spiralLive = !!sources?.spiralLive;
    switch (name) {
        case "wait":
            return deckLive || spiralLive || !!tools.pending;
        case "brief":
            return deckLive || tools.journal;
        case "recall":
            return (
                deckLive || tools.journal || !!tools.agentDeck || !!tools.nowledge || !!tools.reed
            );
        case "assess":
            return tools.assess;
    }
}
