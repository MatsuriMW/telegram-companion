import type { AgentDeckScope } from "../integrations/agent-deck/read-agent-deck-memories";

export interface ContextBridgeSettings {
    agentDeck: boolean;
    agentDeckScope: AgentDeckScope;
    agentDeckInChat: boolean;
    agentDeckInSummary: boolean;
    spiralInChat: boolean;
    spiralInSummary: boolean;
}

export const CONTEXT_BRIDGE_DEFAULTS: ContextBridgeSettings = {
    agentDeck: false,
    agentDeckScope: "all",
    agentDeckInChat: true,
    agentDeckInSummary: true,
    spiralInChat: true,
    spiralInSummary: true,
};

export function restoreContextBridge(
    stored?: Partial<ContextBridgeSettings>,
): ContextBridgeSettings {
    if (!stored || typeof stored !== "object" || Array.isArray(stored)) {
        return { ...CONTEXT_BRIDGE_DEFAULTS };
    }
    return {
        agentDeck:
            typeof stored.agentDeck === "boolean"
                ? stored.agentDeck
                : CONTEXT_BRIDGE_DEFAULTS.agentDeck,
        agentDeckScope: stored.agentDeckScope === "shared" ? "shared" : "all",
        agentDeckInChat:
            typeof stored.agentDeckInChat === "boolean"
                ? stored.agentDeckInChat
                : CONTEXT_BRIDGE_DEFAULTS.agentDeckInChat,
        agentDeckInSummary:
            typeof stored.agentDeckInSummary === "boolean"
                ? stored.agentDeckInSummary
                : CONTEXT_BRIDGE_DEFAULTS.agentDeckInSummary,
        spiralInChat:
            typeof stored.spiralInChat === "boolean"
                ? stored.spiralInChat
                : CONTEXT_BRIDGE_DEFAULTS.spiralInChat,
        spiralInSummary:
            typeof stored.spiralInSummary === "boolean"
                ? stored.spiralInSummary
                : CONTEXT_BRIDGE_DEFAULTS.spiralInSummary,
    };
}
