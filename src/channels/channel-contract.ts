export type ChannelPlatform = "telegram" | "feishu";

export interface ChannelIdentity {
    platform: ChannelPlatform;
    userId: string;
    chatId: string;
    chatType: "dm" | "group" | "channel";
    displayName?: string;
}

export interface ChannelCapabilities {
    interactiveButtons: boolean;
    editMessage: boolean;
    voiceOutput: boolean;
    voiceInput: boolean;
    imageAttachment: boolean;
    protectContent: boolean;
    commandMenuSync: boolean;
    typingIndicator: boolean;
}

export type ChannelHealthState =
    | "idle"
    | "starting"
    | "polling"
    | "retrying"
    | "conflict"
    | "unauthorized"
    | "error";

export interface ChannelHealth {
    platform: ChannelPlatform;
    state: ChannelHealthState;
    since: number;
    retryInSec?: number;
    label?: string;
}

export interface CommandMenuEntry {
    command: string;
    description: string;
}

export type RichBlock =
    | { kind: "heading"; text: string; icon?: string }
    | { kind: "paragraph"; text: string }
    | { kind: "list"; title?: string; items: string[] }
    | { kind: "divider" }
    | { kind: "footnote"; text: string };

export interface ActionButton {
    label: string;
    actionId: string;
    style?: "default" | "primary" | "danger";
}

export interface OutboundAttachment {
    kind: "image" | "voice";
    bytes: Uint8Array;
    mime: string;
    filename: string;
}

export interface OutboundOptions {
    silent?: boolean;
    protectContent?: boolean;
    disableLinkPreview?: boolean;
}

export interface OutboundMessage {
    blocks: RichBlock[];
    actions?: ActionButton[][];
    attachments?: OutboundAttachment[];
    options?: OutboundOptions;
}

export interface SendResult {
    messageId?: string;
}

export interface ProgressHandle {
    update(text: string): Promise<void>;
    finish(): Promise<void>;
}

export interface ChannelAdapter {
    readonly platform: ChannelPlatform;
    readonly capabilities: ChannelCapabilities;
    start(): Promise<void>;
    stop(): Promise<void>;
    getHealth(): ChannelHealth;
    syncCommands(entries: CommandMenuEntry[]): Promise<void>;
    send(chatId: string, msg: OutboundMessage): Promise<SendResult>;
    edit(chatId: string, messageId: string, msg: OutboundMessage): Promise<void>;
    beginProgress(chatId: string, initialText: string): Promise<ProgressHandle>;
}
