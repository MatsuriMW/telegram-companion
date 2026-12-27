import type TelegramCompanionPlugin from "../../plugin/telegram-companion-plugin";
import * as Mustache from "mustache";
import { tr } from "../../localization/select-interface-language";
import { Setting } from "obsidian";

export function renderMessageTemplate(containerEl: HTMLElement, plugin: TelegramCompanionPlugin) {
    const message_template_desc = createFragment((frag) => {
        frag.append(tr("每条消息记成什么样。", "How each message is written. "));
        frag.createEl("a", {
            text: tr("模板里能用的变量（英文）", "Variables you can use"),
            href: "https://github.com/icealtria/obsidian-telegram-inbox/wiki/Message-template",
        });
    });

    new Setting(containerEl)
        .setName(tr("消息模板", "Message template"))
        .setDesc(message_template_desc)
        .addTextArea((textArea) => {
            textArea.inputEl.rows = 3;
            textArea.setValue(plugin.settings.message_template).onChange(async (value) => {
                await plugin.applySettings((s) => {
                    s.message_template = value;
                });
            });
        })
        .addButton((button) => {
            button.setButtonText(tr("检查", "Validate")).onClick(() => {
                try {
                    Mustache.parse(plugin.settings.message_template);
                    templateValidStatus.setText(
                        tr(
                            "✅ 模板格式没问题（只检查了格式，不保证里面的变量名都对）",
                            "✅ The template parses (variable names are not checked)",
                        ),
                    );
                } catch (err) {
                    console.error("Error parsing message template:", err);
                    templateValidStatus.setText(
                        tr(
                            `❌ 模板格式有错：${(err as Error).message}`,
                            `❌ Template error: ${(err as Error).message}`,
                        ),
                    );
                }
            });
        });

    const templateValidStatus = containerEl.createDiv();
}
