import type TGInbox from "./telegram-companion-plugin";
import { ReplyProgress } from "../telegram/delivery/show-progress";
import { restoreRefresh, shouldRefresh } from "../profile/weekly-refresh";
import { fallbackBackend, callModel, type Backend } from "../models/model-backends";
import { FallbackRunner, type ModelReply } from "../models/run-with-fallback";
import { composeReply } from "../chat/compose-reply";
import { type InlineKeyboard, sendOwnerMessage } from "../telegram/delivery/send-owner-message";
import { type CompanionSettings, COMPANION_DEFAULTS } from "../settings/companion-settings";
import { VoiceButtons } from "../telegram/delivery/voice-buttons";
import { ChatSession } from "../chat/chat-session";
import { PersonaNote } from "../chat/persona-note";
import { ProfileWorkflow } from "../profile/profile-workflow";
import { ProfileNote } from "../profile/profile-note";
import { JournalContext } from "../journal/collect-journal-context";
import { debounce, type App } from "obsidian";

export class CompanionRuntime {
    readonly app: App;
    readonly cfg: CompanionSettings;
    readonly saveSoon: import("obsidian").Debouncer<[], void>;
    readonly save: () => Promise<void>;
    readonly journal: JournalContext;
    readonly note: ProfileNote;
    readonly profile: ProfileWorkflow;
    readonly persona: PersonaNote;
    readonly chat: ChatSession;
    readonly voice: VoiceButtons;
    readonly progress = new ReplyProgress();
    readonly owner: () => number | undefined;
    send: (html: string, markup?: InlineKeyboard | null) => Promise<boolean>;
    private disposed = false;
    private runner = new FallbackRunner();
    constructor(plugin: TGInbox) {
        this.app = plugin.app;
        plugin.settings.companion = Object.assign(
            {},
            COMPANION_DEFAULTS,
            plugin.settings.companion || {},
        );
        this.cfg = plugin.settings.companion;
        restoreRefresh(this.cfg);
        this.saveSoon = debounce(
            () => {
                if (!this.disposed)
                    void plugin
                        .saveSettings()
                        .catch(() => console.error("[telegram-companion] Failed to save settings"));
            },
            2000,
            true,
        );

        this.save = () => plugin.saveSettings();
        this.owner = () => plugin.settings.owner_chat_id;
        this.send = (html, markup) => sendOwnerMessage(plugin.bot?.bot, this.owner(), html, markup);
        this.journal = new JournalContext(this.app, () => plugin.settings.daily_note_time_cutoff);
        this.note = new ProfileNote(this.app, this.cfg, () => this.disposed);
        this.profile = new ProfileWorkflow(this.app, this.cfg, this.note, this.journal, {
            disposed: () => this.disposed,
            recipient: this.owner,
            save: this.save,
            send: (html, markup) => this.send(html, markup),
            llm: (prompt, timeout) => this.llm(prompt, timeout),
        });
        this.persona = new PersonaNote(this.app, this.cfg);
        this.voice = new VoiceButtons(this.cfg);
        this.chat = new ChatSession(
            this.cfg,
            this.saveSoon,
            () => this.profile.digestChat(),
            (text, history, mood) => composeReply(this, text, history, mood),
        );
    }
    dispose() {
        this.disposed = true;
        this.saveSoon.cancel();
        this.voice.clear();
        this.progress.dispose();
        void this.save().catch(() => console.error("[telegram-companion] Final save failed"));
    }
    /** 陪伴开没开（插件只在桌面端运行）。 */
    on(): boolean {
        return !!this.cfg.enabled;
    }
    get m(): string {
        return this.cfg.mascot || "";
    }
    // 主后端报错（额度用完、超时、登录失效）时，用设置里的备用后端重试一次
    llmFull(prompt: string, timeoutSec = 240): Promise<ModelReply> {
        return this.runner.run(this.cfg.backend, fallbackBackend(this.cfg), (b) =>
            callModel(this.cfg, prompt, timeoutSec, b),
        );
    }
    async llm(prompt: string, timeoutSec = 240): Promise<string> {
        return (await this.llmFull(prompt, timeoutSec)).text;
    }
    /** 只调指定的后端，不走备用（设置页的测试按钮用）。 */
    llmOn(backend: Backend, prompt: string, timeoutSec = 240): Promise<string> {
        return callModel(this.cfg, prompt, timeoutSec, backend);
    }
    /** 参数或后端变了：下一次重新从主后端试起。 */
    modelChanged = (): void => {
        this.runner.reset();
    };

    async tick() {
        if (!this.on()) return;
        const message = await this.chat.closeIdle();
        if (message) await this.send(message);
        if (this.owner() && shouldRefresh(this.cfg)) await this.profile.profileUpdate();
    }
}
