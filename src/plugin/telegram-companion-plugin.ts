import { registerObsidianCommands } from "./register-obsidian-commands";
import { serialSettingsWriter } from "../settings/persist-plugin-settings";
import { TelegramBot } from "../telegram/start-bot-listener";
import {
    restoreSettings,
    type StoredSettings,
    type PluginSettings,
} from "../settings/plugin-settings";
import { CompanionSettingTab } from "../settings/plugin-settings-tab";
import { runAfterSync } from "../integrations/wait-for-vault-sync";
import { CompanionRuntime } from "./companion-runtime";
import { Pairing } from "../telegram/access/pair-owner";
import { tr } from "../localization/select-interface-language";
import { debounce, Notice, Plugin } from "obsidian";

export default class TelegramCompanionPlugin extends Plugin {
    settings: PluginSettings;
    bot: TelegramBot | null;
    companion: CompanionRuntime;
    /** Pairing code for the first owner; only used while the allowlist is empty. */
    pairing = new Pairing();
    private startup = new AbortController();
    private generation = 0;
    readonly syncMenuSoon = debounce(() => this.bot?.syncMenu(), 1500, true);

    async onload() {
        this.startup = new AbortController();
        const { signal } = this.startup;
        await this.loadSettings();
        if (signal.aborted) return;
        if (this.settings.allow_users.length === 0) this.pairing.renew();
        this.companion = new CompanionRuntime(this);
        this.addSettingTab(new CompanionSettingTab(this.app, this));
        registerObsidianCommands(this);
        this.registerInterval(
            window.setInterval(() => {
                this.companion.tick().catch(() => console.error("[telegram-companion] tick"));
            }, 30 * 1000),
        );

        if (this.settings.disable_auto_reception) {
            this.addRibbonIcon(
                "send",
                tr("Telegram Companion：收一次消息", "Telegram Companion: fetch messages once"),
                () => {
                    void this.fetchOnce();
                },
            );
        }

        // Before layout readiness the vault index may still be missing existing files.
        this.app.workspace.onLayoutReady(() => {
            if (signal.aborted) return;
            if (this.settings.run_after_sync)
                runAfterSync(this.app, signal, () => void this.initBot());
            else void this.initBot();
        });
    }

    async fetchOnce() {
        try {
            if (!this.bot) await this.initBot(false);
            await this.bot?.poller.getUpdates();
        } catch {
            new Notice(tr("接收失败，请检查机器人连接", "Fetch failed. Check the bot connection."));
        }
    }

    async getBotInfo() {
        if (this.bot) {
            return this.bot.bot.api.getMe();
        }
        return null;
    }

    onunload() {
        this.startup.abort();
        this.companion?.dispose();
        void this.stopBot();
    }

    async loadSettings() {
        this.settings = restoreSettings((await this.loadData()) as StoredSettings | null);
    }

    private persist = serialSettingsWriter((snapshot) => this.saveData(snapshot));

    async saveSettings() {
        await this.persist(this.settings);
    }

    async initBot(start = !this.settings.disable_auto_reception) {
        this.startup.abort();
        const generation = ++this.generation;
        await this.detachBot();
        if (generation !== this.generation) return;
        try {
            if (!this.settings.token) {
                new Notice(tr("还没填 Telegram bot token", "No Telegram bot token yet"));
                return;
            }
            this.bot = new TelegramBot({
                app: this.app,
                settings: this.settings,
                companion: this.companion,
                pairing: this.pairing,
                saveSettings: () => this.saveSettings(),
            });
            if (start) {
                this.startBot();
            }
        } catch {
            new Notice(tr("机器人没启动成功", "The bot did not start"));
            this.bot = null;
        }
    }

    startBot() {
        if (!this.bot) return void this.initBot(true);
        new Notice(tr("Telegram 机器人启动中", "Starting the Telegram bot"));
        this.bot.start();
    }

    async stopBot() {
        this.startup.abort();
        this.generation++;
        await this.detachBot();
    }

    private async detachBot() {
        this.syncMenuSoon.cancel();
        const previous = this.bot;
        this.bot = null;
        if (!previous) return;
        previous.queries.close();
        previous.poller.close();
        try {
            await previous.bot.stop();
        } catch {
            console.error("[telegram-companion] Bot stop failed");
        }
    }
}
