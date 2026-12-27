import type {
    ChannelAdapter,
    ChannelCapabilities,
    ChannelHealth,
    CommandMenuEntry,
    OutboundMessage,
    ProgressHandle,
    SendResult,
} from "../channels/channel-contract";
import { editChannelMessage, sendChannelMessage } from "./delivery/send-channel-message";
import type { TelegramBot } from "./start-bot-listener";

export const TELEGRAM_CAPABILITIES: ChannelCapabilities = {
    interactiveButtons: true,
    editMessage: true,
    voiceOutput: true,
    voiceInput: true,
    imageAttachment: true,
    protectContent: true,
    commandMenuSync: true,
    typingIndicator: true,
};

export class TelegramChannelAdapter implements ChannelAdapter {
    readonly platform = "telegram" as const;
    readonly capabilities: ChannelCapabilities = TELEGRAM_CAPABILITIES;

    constructor(private readonly getBot: () => TelegramBot | null) {}

    async start(): Promise<void> {
        this.getBot()?.start();
    }

    async stop(): Promise<void> {
        await this.getBot()?.stop();
    }

    getHealth(): ChannelHealth {
        const status = this.getBot()?.getPollingStatus();
        if (!status) return { platform: "telegram", state: "idle", since: Date.now() };
        return {
            platform: "telegram",
            state: status.state,
            since: status.since,
            ...(status.retryInSec !== undefined ? { retryInSec: status.retryInSec } : {}),
        };
    }

    async syncCommands(entries: CommandMenuEntry[]): Promise<void> {
        const tg = this.getBot();
        if (!tg) return;
        await tg.bot.api.setMyCommands(entries).catch(() => {});
    }

    async send(chatId: string, msg: OutboundMessage): Promise<SendResult> {
        const tg = this.getBot();
        if (!tg) return {};
        return sendChannelMessage(tg.bot, chatId, msg);
    }

    async edit(chatId: string, messageId: string, msg: OutboundMessage): Promise<void> {
        const tg = this.getBot();
        if (!tg) return;
        await editChannelMessage(tg.bot, chatId, messageId, msg);
    }

    async beginProgress(chatId: string, initialText: string): Promise<ProgressHandle> {
        const tg = this.getBot();
        const numericId = Number(chatId);
        let placeholderId: number | null = null;
        if (tg && Number.isSafeInteger(numericId)) {
            const msg = await tg.bot.api.sendMessage(numericId, initialText).catch(() => null);
            placeholderId = msg?.message_id ?? null;
        }
        return {
            update: async (text: string) => {
                if (!tg || placeholderId === null) return;
                await tg.bot.api.editMessageText(numericId, placeholderId, text).catch(() => {});
            },
            finish: async () => {
                if (!tg || placeholderId === null) return;
                await tg.bot.api.deleteMessage(numericId, placeholderId).catch(() => {});
                placeholderId = null;
            },
        };
    }
}
