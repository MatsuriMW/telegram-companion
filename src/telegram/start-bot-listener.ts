import { registerUpdateRoutes } from "./routing/register-update-routes";
import { UpdatePoller } from "./poll-updates";
import { classifyPollingError, type PollingState, type PollingStatus } from "./polling-health";
import type { Pairing } from "./access/pair-owner";
import { type CommandContext, telegramCommands } from "./commands/command-menu";
import { createRestrictToAllowedUsersMiddleware } from "./access/authorize-chat";
import { VaultWriter } from "../capture/save-message";
import { Bot } from "grammy";

const BACKOFF_SECONDS = [5, 15, 30, 60] as const;

export interface BotHost extends CommandContext {
    pairing: Pairing;
    saveSettings: () => Promise<void>;
    onPollingAlert?: (state: "conflict" | "unauthorized") => void;
}
export class TelegramBot {
    readonly bot: Bot;
    readonly queries: ReturnType<typeof registerUpdateRoutes>;
    readonly poller: UpdatePoller;
    private status: PollingStatus = { state: "idle", since: Date.now() };
    private stopController = new AbortController();
    private retryTimer: number | undefined;
    private retryCount = 0;
    private started = false;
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

    getPollingStatus(): PollingStatus {
        return { ...this.status };
    }

    private setStatus(state: PollingState, retryInSec?: number): void {
        this.status = {
            state,
            since: Date.now(),
            ...(retryInSec !== undefined ? { retryInSec } : {}),
        };
    }

    private clearRetryTimer(): void {
        if (this.retryTimer !== undefined) {
            window.clearTimeout(this.retryTimer);
            this.retryTimer = undefined;
        }
    }

    /** Register the "/" menu: the commands that work with what is installed, and the user's own. */
    syncMenu(): void {
        this.bot.api.setMyCommands(telegramCommands(this.host)).catch(() => {});
    }

    start(): void {
        if (this.started || this.stopController.signal.aborted) return;
        this.started = true;
        this.launch();
    }

    private launch(): void {
        if (this.stopController.signal.aborted) return;
        this.setStatus("starting");
        this.bot
            .start({
                onStart: () => {
                    if (this.stopController.signal.aborted) return;
                    this.retryCount = 0;
                    this.setStatus("polling");
                    this.syncMenu();
                },
            })
            .catch((err: unknown) => {
                if (this.stopController.signal.aborted) return;
                const kind = classifyPollingError(err);
                if (kind === "conflict") {
                    this.started = false;
                    this.setStatus("conflict");
                    console.error("[telegram-companion] Polling conflict");
                    this.host.onPollingAlert?.("conflict");
                    return;
                }
                if (kind === "unauthorized") {
                    this.started = false;
                    this.setStatus("unauthorized");
                    console.error("[telegram-companion] Polling unauthorized");
                    this.host.onPollingAlert?.("unauthorized");
                    return;
                }
                if (kind === "transient") {
                    const delaySec =
                        BACKOFF_SECONDS[Math.min(this.retryCount++, BACKOFF_SECONDS.length - 1)];
                    this.setStatus("retrying", delaySec);
                    console.warn("[telegram-companion] Polling interrupted, retrying");
                    this.clearRetryTimer();
                    this.retryTimer = window.setTimeout(() => {
                        this.retryTimer = undefined;
                        if (this.stopController.signal.aborted) return;
                        this.launch();
                    }, delaySec * 1000);
                    return;
                }
                this.started = false;
                this.setStatus("error");
                console.error("[telegram-companion] bot stopped");
            });
    }

    async stop(): Promise<void> {
        this.stopController.abort();
        this.started = false;
        this.clearRetryTimer();
        if (this.status.state !== "idle") this.setStatus("idle");
        await this.bot.stop();
    }
}
