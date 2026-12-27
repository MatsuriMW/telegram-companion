import type TelegramCompanionPlugin from "./telegram-companion-plugin";
import { ReplyProgress } from "../telegram/delivery/show-progress";
import { shouldRefresh } from "../profile/weekly-refresh";
import { fallbackBackend, callModel, type Backend } from "../models/model-backends";
import { FallbackRunner, type ModelReply } from "../models/run-with-fallback";
import { composeReply } from "../chat/compose-reply";
import { type InlineKeyboard, sendOwnerMessage } from "../telegram/delivery/send-owner-message";
import type { CompanionSettings } from "../settings/companion-settings";
import type { CompanionRuntimeState } from "../settings/companion-runtime-state";
import { VoiceButtons } from "../telegram/delivery/voice-buttons";
import { CaptureCorrections } from "../telegram/delivery/capture-correction";
import { SpeechTranscriber } from "../voice/run-transcribe-command";
import {
    collectChatBridgeContext,
    collectSummaryBridgeContext,
} from "../integrations/context-bridge";
import { ChatSession } from "../chat/chat-session";
import { PersonaNote } from "../chat/persona-note";
import { ProfileWorkflow } from "../profile/profile-workflow";
import { ProfileNote } from "../profile/profile-note";
import { JournalContext } from "../journal/collect-journal-context";
import { debounce, type App } from "obsidian";

export class CompanionRuntime {
    readonly app: App;
    readonly cfg: CompanionSettings;
    readonly state: CompanionRuntimeState;
    readonly saveSoon: import("obsidian").Debouncer<[], void>;
    readonly save: () => Promise<void>;
    readonly saveState: () => Promise<void>;
    readonly journal: JournalContext;
    readonly note: ProfileNote;
    readonly profile: ProfileWorkflow;
    readonly persona: PersonaNote;
    readonly chat: ChatSession;
    readonly voice: VoiceButtons;
    readonly transcriber = new SpeechTranscriber();
    readonly corrections = new CaptureCorrections();
    readonly progress = new ReplyProgress();
    readonly owner: () => number | undefined;
    readonly chatBridgeContext: (text: string) => Promise<string>;
    readonly summaryBridgeContext: (
        day: ReturnType<JournalContext["dayAt"]>,
        recordedFile?: import("obsidian").TFile,
    ) => Promise<string>;
    send: (html: string, markup?: InlineKeyboard | null) => Promise<boolean>;
    private disposed = false;
    private runner = new FallbackRunner();
    constructor(plugin: TelegramCompanionPlugin) {
        this.app = plugin.app;
        this.cfg = plugin.settings.companion;
        this.state = plugin.runtimeState;
        this.saveSoon = debounce(
            () => {
                if (!this.disposed)
                    void plugin
                        .saveRuntimeState()
                        .catch(() =>
                            console.error("[telegram-companion] Failed to save runtime state"),
                        );
            },
            2000,
            true,
        );

        this.save = () => plugin.saveSettings();
        this.saveState = () => plugin.saveRuntimeState();
        this.owner = () => plugin.settings.owner_chat_id;
        this.send = (html, markup) => sendOwnerMessage(plugin.bot?.bot, this.owner(), html, markup);
        this.journal = new JournalContext(this.app, () => plugin.settings.daily_note_time_cutoff);
        this.note = new ProfileNote(this.app, this.cfg, () => this.disposed);
        this.profile = new ProfileWorkflow(
            this.app,
            this.cfg,
            this.state,
            this.note,
            this.journal,
            {
                disposed: () => this.disposed,
                recipient: this.owner,
                save: this.saveState,
                send: (html, markup) => this.send(html, markup),
                llm: (prompt, timeout) => this.llm(prompt, timeout),
            },
        );
        this.persona = new PersonaNote(this.app, this.cfg);
        this.voice = new VoiceButtons(this.cfg);
        this.chatBridgeContext = (text) =>
            collectChatBridgeContext(
                this.app,
                plugin.settings.contextBridge,
                text,
                plugin.settings.privateTools.excluded,
            );
        this.summaryBridgeContext = async (day, recordedFile) => {
            const raw = recordedFile
                ? await this.app.vault.read(recordedFile).catch(() => "")
                : await this.journal.readDay(day).catch(() => "");
            return collectSummaryBridgeContext(this.app, plugin.settings.contextBridge, raw);
        };
        this.chat = new ChatSession(
            this.cfg,
            this.state,
            this.saveSoon,
            () => this.profile.digestChat(),
            (text, history, mood) => composeReply(this, text, history, mood),
        );
    }
    dispose() {
        this.disposed = true;
        this.saveSoon.cancel();
        this.chat.clearPending();
        this.corrections.clear();
        this.transcriber.dispose();
        this.voice.clear();
        this.progress.dispose();
        void this.saveState().catch(() => console.error("[telegram-companion] Final save failed"));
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
        if (this.disposed || !this.on()) return;
        const message = await this.chat.closeIdle();
        if (this.disposed) return;
        if (message) await this.send(message);
        if (this.owner() && shouldRefresh(this.cfg, this.state)) await this.profile.profileUpdate();
    }
}
