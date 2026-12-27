import type { App } from "obsidian";
import { agentDeckPlugin } from "./agent-deck/agent-deck-plugin";
import { notifyPlugin } from "./nautilus-notify";
import { spiralPlugin } from "./nautilus-spiral";

export interface InstalledIntegrations {
    spiral: boolean;
    notify: boolean;
    agentDeck: boolean;
}

export function detectInstalledIntegrations(
    app: App,
    agentDeckEnabled: boolean,
): InstalledIntegrations {
    return {
        spiral: !!spiralPlugin(app),
        notify: !!notifyPlugin(app),
        agentDeck: !!agentDeckPlugin(app) && agentDeckEnabled,
    };
}
