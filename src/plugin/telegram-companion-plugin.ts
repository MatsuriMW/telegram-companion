import { registerObsidianCommands } from "./register-obsidian-commands";
import { serialSettingsWriter } from "../settings/persist-plugin-settings";
import { TelegramBot } from "../telegram/start-bot-listener";
import { DEFAULT_SETTINGS, type TGInboxSettings } from "../settings/plugin-settings";
import { TGInboxSettingTab } from "../settings/plugin-settings-tab";
import { runAfterSync } from "./wait-for-vault-sync";
import { CompanionRuntime } from "./companion-runtime";
import { Pairing } from "../telegram/access/pair-owner";
import { tr } from "../localization/select-interface-language";
import { Notice, Plugin } from "obsidian";

export default class TGInbox extends Plugin {
    settings: TGInboxSettings;
    bot: TelegramBot | null;
    companion: CompanionRuntime;
    /** Pairing code for the first owner; only used while the allowlist is empty. */
    pairing = new Pairing();
    botInfo: {
        username: string;
        isConnected: boolean;
    };

    async onload() {
        this.addSettingTab(new TGInboxSettingTab(this.app, this));
        registerObsidianCommands(this);
        await this.loadSettings();
        if (this.settings.allow_users.length === 0) this.pairing.renew();
        this.companion = new CompanionRuntime(this);
        this.registerInterval(
            window.setInterval(() => {
                this.companion.tick().catch((e) => console.error("[telegram-companion] tick", e));
            }, 30 * 1000),
        );

        if (this.settings.disable_auto_reception) {
            this.addRibbonIcon(
                "send",
                tr("Telegram Companion：收一次消息", "Telegram Companion: fetch messages once"),
                () => {
                    void this.bot?.poller.getUpdates();
                },
            );
        }

        // Defer bot startup until the workspace (and therefore the vault file
        // index) is ready. Otherwise the queued Telegram updates that arrive in
        // the burst right after `onload` are processed before
        // getAbstractFileByPath/getFileByPath work, which makes createTargetFile
        // spuriously try to re-create an existing folder ("Folder already
        // exists") and silently drop those messages.
        this.app.workspace.onLayoutReady(() => {
            if (this.settings.run_after_sync) {
                runAfterSync(this.app, () => {
                    void this.initBot();
                });
            } else {
                void this.initBot();
            }
        });
    }

    async getBotInfo() {
        if (this.bot) {
            return this.bot.bot.api.getMe();
        }
        return null;
    }

    onunload() {
        this.companion?.dispose();
        void this.stopBot();
    }

    async loadSettings() {
        this.settings = Object.assign(
            {},
            DEFAULT_SETTINGS,
            (await this.loadData()) as Partial<TGInboxSettings>,
        );
        // Installs from before the setup checklist: a known owner chat means messages have come in.
        if (this.settings.first_message_saved === undefined && this.settings.owner_chat_id) {
            this.settings.first_message_saved = true;
        }
    }

    private persist = serialSettingsWriter((snapshot) => this.saveData(snapshot));

    async saveSettings() {
        await this.persist(this.settings);
    }

    async initBot() {
        try {
            if (!this.settings.token) {
                new Notice(tr("还没填 Telegram bot token", "No Telegram bot token yet"));
                return;
            }
            await this.stopBot();
            this.bot = new TelegramBot({
                app: this.app,
                settings: this.settings,
                companion: this.companion,
                pairing: this.pairing,
                saveSettings: () => this.saveSettings(),
            });
            if (!this.settings.disable_auto_reception) {
                this.startBot();
            }
        } catch (error) {
            console.error("Error launching bot:", error);
            new Notice(tr("机器人没启动成功", "The bot did not start"));
            this.bot = null;
        }
    }

    startBot() {
        new Notice(tr("Telegram 机器人启动中", "Starting the Telegram bot"));
        if (this.bot) {
            this.bot.start();
        }
    }

    async stopBot() {
        try {
            if (this.bot) {
                await this.bot.bot.stop();
                new Notice(tr("Telegram 机器人已停止", "Telegram bot stopped"));
            }
        } catch (error) {
            console.error("Error stopping bot:", error);
        }
    }
}
