import { registerObsidianCommands } from "./register-obsidian-commands";
import { serialSnapshotWriter } from "../settings/persist-plugin-settings";
import { TelegramBot } from "../telegram/start-bot-listener";
import { TelegramChannelAdapter } from "../telegram/telegram-channel-adapter";
import { ChannelRegistry } from "../channels/channel-registry";
import type { PollingStatus } from "../telegram/polling-health";
import {
    restoreSettings,
    type StoredSettings,
    type PluginSettings,
} from "../settings/plugin-settings";
import {
    defaultRuntimeState,
    restoreRuntimeState,
    type CompanionRuntimeState,
    type StoredRuntimeState,
} from "../settings/companion-runtime-state";
import { CompanionSettingTab } from "../settings/plugin-settings-tab";
import { runAfterSync } from "../integrations/wait-for-vault-sync";
import { CompanionRuntime } from "./companion-runtime";
import { Pairing } from "../telegram/access/pair-owner";
import { tr } from "../localization/select-interface-language";
import { debounce, normalizePath, Notice, Plugin } from "obsidian";

export default class TelegramCompanionPlugin extends Plugin {
    settings: PluginSettings;
    runtimeState: CompanionRuntimeState = defaultRuntimeState();
    bot: TelegramBot | null;
    readonly channels = new ChannelRegistry();
    companion: CompanionRuntime;
    /** Pairing code for the first owner; only used while the allowlist is empty. */
    pairing = new Pairing();
    private startup = new AbortController();
    private generation = 0;
    private lastPollingAlert: "conflict" | "unauthorized" | null = null;
    readonly syncMenuSoon = debounce(() => this.bot?.syncMenu(), 1500, true);

    async onload() {
        this.startup = new AbortController();
        const { signal } = this.startup;
        await this.loadSettings();
        if (signal.aborted) return;
        if (this.settings.allow_users.length === 0) this.pairing.renew();
        this.companion = new CompanionRuntime(this);
        this.channels.register(new TelegramChannelAdapter(() => this.bot));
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

    getPollingStatus(): PollingStatus | null {
        return this.bot ? this.bot.getPollingStatus() : null;
    }

    onunload() {
        this.startup.abort();
        this.companion?.dispose();
        void this.stopBot();
    }

    private runtimeStatePath(): string | null {
        const dir =
            this.manifest?.dir ||
            (this.manifest?.id ? `${this.app.vault.configDir}/plugins/${this.manifest.id}` : "");
        return dir ? normalizePath(`${dir}/runtime-state.json`) : null;
    }

    async loadRuntimeStateData(): Promise<StoredRuntimeState | null> {
        const path = this.runtimeStatePath();
        const adapter = this.app.vault.adapter;
        if (!path || !adapter?.exists || !adapter?.read) return null;
        let raw: string;
        try {
            if (!(await adapter.exists(path))) return null;
            raw = await adapter.read(path);
        } catch {
            console.error("[telegram-companion] Failed to read runtime state");
            return null;
        }
        try {
            const parsed: unknown = JSON.parse(raw);
            if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
                console.error("[telegram-companion] Invalid runtime state payload");
                return null;
            }
            return parsed;
        } catch {
            console.error("[telegram-companion] Invalid runtime state JSON");
            return null;
        }
    }

    async saveRuntimeStateData(snapshot: CompanionRuntimeState): Promise<void> {
        const path = this.runtimeStatePath();
        const adapter = this.app.vault.adapter;
        if (!path || !adapter?.write) throw new Error("Runtime state storage unavailable");
        await adapter.write(path, JSON.stringify(snapshot, null, 2));
    }

    async loadSettings() {
        const stored = (await this.loadData()) as StoredSettings | null;
        const storedState = await this.loadRuntimeStateData();
        const { state, migratedFromLegacy } = restoreRuntimeState(storedState, stored?.companion);
        this.settings = restoreSettings(stored);
        this.runtimeState = state;
        if (migratedFromLegacy) {
            try {
                await this.saveRuntimeState();
                await this.saveSettings();
            } catch {
                console.error("[telegram-companion] Runtime state migration failed");
            }
        }
    }

    private persist = serialSnapshotWriter<PluginSettings>((snapshot) => this.saveData(snapshot));
    private persistState = serialSnapshotWriter<CompanionRuntimeState>((snapshot) =>
        this.saveRuntimeStateData(snapshot),
    );

    async saveSettings() {
        await this.persist(this.settings);
    }

    async saveRuntimeState() {
        await this.persistState(this.runtimeState);
    }

    async applySettings(
        mutate?: (settings: PluginSettings) => void,
        options?: { syncMenu?: boolean; resetModel?: boolean },
    ) {
        mutate?.(this.settings);
        if (options?.resetModel) this.companion?.modelChanged();
        this.bot?.queries.invalidate();
        await this.saveSettings();
        if (options?.syncMenu) this.syncMenuSoon();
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
            this.lastPollingAlert = null;
            this.bot = new TelegramBot({
                app: this.app,
                settings: this.settings,
                companion: this.companion,
                pairing: this.pairing,
                saveSettings: () => this.saveSettings(),
                onPollingAlert: (state) => this.handlePollingAlert(state),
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

    private handlePollingAlert(state: "conflict" | "unauthorized") {
        if (this.lastPollingAlert === state) return;
        this.lastPollingAlert = state;
        new Notice(
            state === "conflict"
                ? tr(
                      "Telegram 轮询冲突：另一台设备正在使用同一个 Bot token，已停止重试。",
                      "Telegram polling conflict: another device is using the same bot token. Retrying stopped.",
                  )
                : tr(
                      "Telegram Bot token 无效或已撤销，已停止轮询。",
                      "Telegram bot token is invalid or revoked. Polling stopped.",
                  ),
            10000,
        );
    }

    private async detachBot() {
        this.syncMenuSoon.cancel();
        this.lastPollingAlert = null;
        const previous = this.bot;
        this.bot = null;
        if (!previous) return;
        previous.queries.close();
        previous.poller.close();
        try {
            await previous.stop();
        } catch {
            console.error("[telegram-companion] Bot stop failed");
        }
    }
}
