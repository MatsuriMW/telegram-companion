import { registerUpdateRoutes } from "./routing/register-update-routes";
import { UpdatePoller } from "./poll-updates";
import type { Pairing } from "./access/pair-owner";
import { type CommandContext, telegramCommands } from "./commands/command-menu";
import { createRestrictToAllowedUsersMiddleware } from "./access/authorize-chat";
import { VaultWriter } from "../capture/save-message";
import { Bot } from "grammy";

export interface BotHost extends CommandContext {
    pairing: Pairing;
    saveSettings: () => Promise<void>;
}
export class TelegramBot {
    readonly bot: Bot;
    readonly queries: ReturnType<typeof registerUpdateRoutes>;
    readonly poller: UpdatePoller;
    constructor(private host: BotHost) {
        const { app, settings, saveSettings, pairing } = host;
        const vaultWriter = new VaultWriter(app, app.vault, settings, saveSettings);
        this.bot = new Bot(settings.token);
        this.poller = new UpdatePoller(this.bot);
        this.bot.use(
            createRestrictToAllowedUsersMiddleware(
                settings,
                () => {
                    void saveSettings().catch(() =>
                        console.error("[telegram-companion] Failed to save settings"),
                    );
                },
                {
                    pairing,
                    onPaired: saveSettings,
                },
            ),
        );
        this.queries = registerUpdateRoutes(this.bot, vaultWriter, host);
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
