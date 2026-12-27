import type TelegramCompanionPlugin from "../../plugin/telegram-companion-plugin";
import { tr } from "../../localization/select-interface-language";
import { Setting } from "obsidian";

export function renderMarkdownOptions(containerEl: HTMLElement, plugin: TelegramCompanionPlugin) {
    new Setting(containerEl)
        .setName(tr("去掉文字格式", "Remove formatting"))
        .setDesc(
            createFragment((fragment) => {
                fragment.append(
                    tr("去掉消息里的", "Remove "),
                    createEl("b", { text: tr("粗体", "bold") }),
                    tr("、", ", "),
                    createEl("i", { text: tr("斜体", "italic") }),
                    tr("、", ", "),
                    createEl("s", { text: tr("删除线", "strikethrough") }),
                    tr("等格式", " and other formatting from messages"),
                );
            }),
        )
        .addToggle((toggle) => {
            toggle.setValue(plugin.settings.remove_formatting).onChange(async (value) => {
                await plugin.applySettings((s) => {
                    s.remove_formatting = value;
                });
                markdownEscaper.setDisabled(value);
                markdownEscaper.settingEl.classList.toggle("tg-companion-disabled-field", value);
            });
        });

    const markdownEscaper = new Setting(containerEl)
        .setName(tr("转义 Markdown 符号", "Escape Markdown"))
        .setDesc(
            tr(
                "让消息里的 Markdown 符号原样显示。比如 [link](https://example.com) 会显示成这串字符，而不是一个链接",
                "Show Markdown characters in messages as they are; [link](https://example.com) stays text instead of becoming a link",
            ),
        )
        .addToggle((toggle) => {
            toggle.setValue(plugin.settings.markdown_escaper).onChange(async (value) => {
                await plugin.applySettings((s) => {
                    s.markdown_escaper = value;
                });
            });
        });

    if (plugin.settings.remove_formatting) {
        markdownEscaper.setDisabled(true);
        markdownEscaper.settingEl.classList.add("tg-companion-disabled-field");
    }
}
