import { registerUpdateRoutes } from "./routing/register-update-routes";
import { UpdatePoller } from "./poll-updates";
import type { Pairing } from "./access/pair-owner";
import { type CommandContext, telegramCommands } from "./commands/command-menu";
import { createRestrictToAllowedUsersMiddleware } from "./access/authorize-chat";
import { createRecordUpdateIdMiddleware } from "./record-update-offset";
import { VaultWriter } from "../capture/save-message";
import { Bot } from "grammy";

export interface BotHost extends CommandContext {
    pairing: Pairing;
    saveSettings: () => Promise<void>;
}
export class TelegramBot {
    readonly bot: Bot;
    readonly poller: UpdatePoller;
    constructor(private host: BotHost) {
        const { app, settings, companion, saveSettings, pairing } = host;
        const vaultWriter = new VaultWriter(app, app.vault, settings, saveSettings);
        this.bot = new Bot(settings.token);
        this.poller = new UpdatePoller(this.bot);
        if (settings.disable_auto_reception)
            this.bot.init().catch(() => console.error("[telegram-companion] bot init failed"));
        this.bot.use(
            createRestrictToAllowedUsersMiddleware(settings, () => companion.saveSoon(), {
                pairing,
                onPaired: () => void saveSettings(),
            }),
        );
        this.bot.use(createRecordUpdateIdMiddleware((id) => this.poller.record(id)));
        registerUpdateRoutes(this.bot, vaultWriter, host);
        this.bot.catch(() => console.error("[telegram-companion] Telegram update failed"));
    }
    /** Register the "/" menu: the commands that work with what is installed, and the user's own. */
    syncMenu(): void {
        this.bot.api.setMyCommands(telegramCommands(this.host)).catch(() => {});
    }

    start(): void {
        this.syncMenu();
        this.bot.start().catch(() => console.error("[telegram-companion] bot stopped"));
    }
}
