import { SpeechQueue } from "../../voice/run-speech-command";
import { speakable } from "../../voice/prepare-speech-text";
import { tr } from "../../localization/select-interface-language";
import type { InlineKeyboard } from "./send-owner-message";
import type { VoiceMode, CompanionSettings } from "../../settings/companion-settings";

export class VoiceButtons {
    constructor(private cfg: CompanionSettings) {}
    // 挂着 🔊 按钮的回复原文，点了才念；只留最近这些条
    private voiceTexts = new Map<string, string>();
    private speech = new SpeechQueue();
    /** 现在用哪种语音回复；没填配音命令就当关着。 */
    voiceMode(): VoiceMode {
        return this.cfg.voiceCommand.trim() ? this.cfg.voiceMode : "off";
    }
    /** 记下一条回复的原文（点按钮时用），返回它的编号；只留最近 100 条。 */
    keepText(html: string): string {
        const id = crypto.randomUUID();
        this.voiceTexts.set(id, html);
        if (this.voiceTexts.size > 100)
            this.voiceTexts.delete(this.voiceTexts.keys().next().value as string);
        return id;
    }
    /** 回复下面的 🔊 按钮；点了再念。 */
    voiceButton(html: string): InlineKeyboard {
        return {
            inline_keyboard: [
                [
                    {
                        text: tr("🔊 念给我听", "🔊 Read it to me"),
                        callback_data: `co|tts|${this.keepText(html)}`,
                    },
                ],
            ],
        };
    }
    /** 语音模式里语音下面的按钮：看文字 / 收起文字。 */
    textButton(id: string, shown: boolean): InlineKeyboard {
        return {
            inline_keyboard: [
                [
                    shown
                        ? { text: tr("收起文字", "Hide text"), callback_data: `co|vhide|${id}` }
                        : { text: tr("📝 看文字", "📝 Show text"), callback_data: `co|vtxt|${id}` },
                ],
            ],
        };
    }
    voiceText(id: string): string | undefined {
        return this.voiceTexts.get(id);
    }
    /** 把一条回复念成语音；没有念得出来的字时返回 null。 */
    async speak(html: string): Promise<Uint8Array | null> {
        const text = speakable(html);
        return text ? this.speech.synthesize(this.cfg.voiceCommand, text) : null;
    }
    clear() {
        this.voiceTexts.clear();
        this.speech.dispose();
    }
}
