import type TelegramCompanionPlugin from "../../plugin/telegram-companion-plugin";
import { toggleVisibility } from "../conditional-fields";
import { tr } from "../../localization/select-interface-language";
import { Setting } from "obsidian";

export function renderNoteDestination(containerEl: HTMLElement, plugin: TelegramCompanionPlugin) {
    new Setting(containerEl)
        .setName(tr("存到指定的笔记", "Save to a fixed note"))
        .setDesc(
            tr(
                "不记进日记，改记到你指定的笔记里",
                "Save messages to a note of your choice instead of the daily note",
            ),
        )
        .addToggle((toggle) => {
            toggle.setValue(plugin.settings.is_custom_file).onChange(async (value) => {
                await plugin.applySettings((s) => {
                    s.is_custom_file = value;
                });
                toggleVisibility(customPathContainer, value);
            });
        });

    const custom_path_desc = createFragment((frag) => {
        frag.append(tr("消息存到哪篇笔记。", "The note messages are saved to. "));
        frag.createEl("a", {
            text: tr("路径里能用的变量（英文）", "Variables you can use"),
            href: "https://github.com/icealtria/obsidian-telegram-inbox/wiki/Custom-path",
        });
    });

    const customPathContainer = containerEl.createDiv({
        cls: "tg-companion-conditional-fields",
    });
    toggleVisibility(customPathContainer, plugin.settings.is_custom_file);

    new Setting(customPathContainer)
        .setName(tr("笔记路径", "Note path"))
        .setDesc(custom_path_desc)
        .addText((text) => {
            text.setPlaceholder(tr("默认：Telegram-Inbox.md", "Default: Telegram-Inbox.md"))
                .setValue(plugin.settings.custom_file_path)
                .onChange((value) => {
                    void plugin.applySettings((s) => {
                        s.custom_file_path = value;
                    });
                });
        });
}
