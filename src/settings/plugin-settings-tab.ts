import type TGInbox from "../plugin/telegram-companion-plugin";
import { renderCatchphraseEditor } from "./render-catchphrase-editor";
import { renderPersonaOptions } from "./render-persona-options";
import { renderPersonalGuide } from "./render-personal-guide";
import { renderModelOptions } from "./render-model-options";
import { renderVoiceOptions } from "./render-voice-options";
import { renderProfileOptions } from "./render-profile-options";
import { renderChatOptions } from "./render-chat-options";
import { companionControls } from "./companion-controls";
import { renderCaptureOptions } from "./render-capture-options";
import { renderTelegramConnection } from "./render-telegram-connection";
import { renderSetupChecklist } from "./render-setup-checklist";
import { tr } from "../localization/select-interface-language";
import { type App, Component, PluginSettingTab, Setting } from "obsidian";

export class TGInboxSettingTab extends PluginSettingTab {
    plugin: TGInbox;
    statusEl: HTMLDivElement;
    setupEl: HTMLDivElement;
    private botName: string | null = null;
    // Owns the Markdown rendered inside the tab; unloaded each time the tab closes or redraws.
    private rendered = new Component();

    constructor(app: App, plugin: TGInbox) {
        super(app, plugin);
        this.plugin = plugin;
    }

    display(): void {
        this.renderSettings();
    }
    private renderSettings() {
        const { containerEl } = this;

        containerEl.empty();
        this.rendered.unload();
        this.rendered = new Component();
        this.rendered.load();

        const botSettingsTitle = containerEl.createDiv({
            cls: "tg-companion-connection-heading",
        });

        new Setting(botSettingsTitle).setName(tr("机器人", "Bot")).setHeading();

        this.statusEl = botSettingsTitle.createDiv({
            cls: "tg-companion-connection-status",
        });

        // The setup checklist goes above everything else.
        this.setupEl = createDiv();
        containerEl.insertBefore(this.setupEl, botSettingsTitle);
        this.drawSetup();

        void this.updateStatus();

        this.rendered.registerInterval(
            window.setInterval(() => {
                void this.updateStatus();
            }, 5000),
        );

        const redraw = () => this.renderSettings();
        renderTelegramConnection(containerEl, this.plugin, this.statusEl, () => this.drawSetup());
        renderCaptureOptions(containerEl, this.plugin, redraw);
        const controls = companionControls(containerEl, this.plugin, redraw);
        renderChatOptions(controls);
        renderPersonaOptions(controls);
        renderCatchphraseEditor(controls);
        renderProfileOptions(controls);
        renderVoiceOptions(controls);
        renderModelOptions(controls);
        renderPersonalGuide(containerEl, this.plugin, this.rendered);
    }
    hide() {
        this.rendered.unload();
    }

    async updateStatus() {
        try {
            const me = await this.plugin.getBotInfo();
            this.botName = me?.username ?? null;
        } catch {
            this.botName = null;
        }
        this.statusEl.setText(
            this.botName
                ? tr(`✅ 已连接 @${this.botName}`, `✅ Connected @${this.botName}`)
                : tr("❌ 没连上", "❌ Not connected"),
        );
        this.drawSetup();
    }

    private drawSetup() {
        if (this.setupEl)
            renderSetupChecklist(this.setupEl, this.plugin, this.botName, () => this.drawSetup());
    }
}
