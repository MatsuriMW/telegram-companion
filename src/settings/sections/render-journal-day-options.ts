import type TelegramCompanionPlugin from "../../plugin/telegram-companion-plugin";
import { localCutoff, journalDayAt, journalPolicy } from "../../journal/journal-day";
import { resolveDailyNote } from "../../journal/resolve-daily-note";
import { tr } from "../../localization/select-interface-language";
import { moment, Setting } from "obsidian";

export function renderJournalDayOptions(containerEl: HTMLElement, plugin: TelegramCompanionPlugin) {
    const describeDay = () => {
        const { minutes, fromSpiral } = journalPolicy(
            plugin.app,
            plugin.settings.daily_note_time_cutoff,
        );
        const { daily, spiral } = resolveDailyNote(plugin.app, journalDayAt(moment(), minutes));
        const effective =
            String(Math.floor(minutes / 60)).padStart(2, "0") +
            ":" +
            String(minutes % 60).padStart(2, "0");
        const source = fromSpiral ? tr("螺旋日程", "Nautilus Spiral") : "Telegram Companion";
        const mismatch =
            daily && spiral && daily !== spiral
                ? tr(
                      ` 本插件读写 ${daily}，螺旋日程使用 ${spiral}，统计可能不同。`,
                      ` This plugin uses ${daily}. Spiral uses ${spiral}. Totals may differ.`,
                  )
                : "";
        return (
            tr(
                `当前日界为 ${effective}（${source}）。此前算前一天。下方填写本插件的 HH:MM。`,
                `Effective day boundary ${effective} (${source}). Earlier messages count toward the previous day. Set local fallback as HH:MM.`,
            ) + mismatch
        );
    };
    const timeCutoffSetting = new Setting(containerEl)
        .setName(tr("日界时间", "Day starts at"))
        .setDesc(describeDay())
        .addText((text) => {
            text.setPlaceholder("00:00")
                .setValue(plugin.settings.daily_note_time_cutoff)
                .onChange((value) => {
                    validateAndSetTimeCutoff(value, text.inputEl, timeCutoffSetting);
                });
        });

    function validateAndSetTimeCutoff(value: string, inputEl: HTMLInputElement, setting: Setting) {
        if (localCutoff(value) !== null) {
            const saving = plugin.applySettings((s) => {
                s.daily_note_time_cutoff = value;
            });
            setting.setDesc(describeDay());
            inputEl.classList.remove("tg-companion-invalid-time");
            void saving;
        } else {
            inputEl.classList.add("tg-companion-invalid-time");
            showErrorText(
                setting,
                tr(
                    "时间格式不对，要写成 HH:MM（00:00–23:59）",
                    "Wrong format; use HH:MM (00:00–23:59)",
                ),
            );
        }
    }

    function showErrorText(setting: Setting, message: string) {
        if (setting.descEl.querySelector(".tg-companion-day-error")) return;

        setting.descEl.createDiv({
            cls: "tg-companion-day-error",
            text: message,
        });
    }
}
