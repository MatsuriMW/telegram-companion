import type { App } from "obsidian";
import type {
    ChannelCapabilities,
    CommandMenuEntry,
    OutboundMessage,
} from "../channels/channel-contract";
import { visibleMenuCommands, type CommandAvailability } from "../commands/command-catalog";
import { customMenuCommands } from "../commands/custom-command-menu";
import { buildHelpDocument } from "../commands/command-help-document";
import {
    detectInstalledIntegrations,
    type InstalledIntegrations,
} from "../integrations/plugin-availability";
import type { CompanionRuntime } from "../plugin/companion-runtime";
import type { PluginSettings } from "../settings/plugin-settings";

export interface CommandContext {
    app: App;
    settings: PluginSettings;
    companion: CompanionRuntime;
}

export interface Availability extends InstalledIntegrations {
    companion: boolean;
}

export function available(plugin: CommandContext): Availability {
    return {
        companion: plugin.companion.on(),
        ...detectInstalledIntegrations(plugin.app, !!plugin.settings.contextBridge.agentDeck),
    };
}

export function commandAvailability(plugin: CommandContext): CommandAvailability {
    const a = available(plugin);
    const tools = plugin.settings.privateTools;
    return {
        companion: a.companion,
        spiral: a.spiral,
        notify: a.notify,
        agentDeck: a.agentDeck,
        voiceReady: !!plugin.companion.cfg.voiceCommand.trim(),
        privateBound: !!tools.userId,
        journalRecall: !!tools.journal,
        assess: !!tools.assess,
        hasExternalSnapshot: !!(tools.agentDeck || tools.nowledge || tools.reed),
        hasPendingSnapshot: !!tools.pending,
    };
}

export function channelMenuCommands(
    plugin: CommandContext,
    caps: ChannelCapabilities,
): CommandMenuEntry[] {
    const out = visibleMenuCommands(commandAvailability(plugin), caps);
    for (const custom of customMenuCommands(plugin.settings.custom_commands)) {
        if (!out.some((o) => o.command === custom.command)) out.push(custom);
    }
    return out;
}

export function buildChannelHelp(
    plugin: CommandContext,
    caps: ChannelCapabilities,
): OutboundMessage {
    return buildHelpDocument({
        availability: commandAvailability(plugin),
        capabilities: caps,
        mascot: plugin.companion.m,
        customCommands: plugin.settings.custom_commands,
        quipsOn: plugin.companion.cfg.quipsOn,
        quipWords: plugin.companion.cfg.quips.map((q) => q.words),
    });
}
