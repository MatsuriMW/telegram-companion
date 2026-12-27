import type TelegramCompanionPlugin from "../../plugin/telegram-companion-plugin";
import { toggleVisibility } from "../conditional-fields";
import { tr } from "../../localization/select-interface-language";
import { Setting } from "obsidian";

export function renderNotePlacement(containerEl: HTMLElement, plugin: TelegramCompanionPlugin) {
    new Setting(containerEl)
        .setName(tr("新消息放在上面", "Newest first"))
        .setDesc(tr("倒序排列，最新的消息在最前面", "Put the newest message at the top"))
        .addToggle((toggle) => {
            toggle.setValue(plugin.settings.reverse_order).onChange(async (value) => {
                await plugin.applySettings((s) => {
                    s.reverse_order = value;
                });
            });
        });

    new Setting(containerEl)
        .setName(tr("插到某个标题后面", "Insert after a heading"))
        .setDesc(
            tr(
                "把消息插到日记里指定的那一行后面，而不是文末",
                "Insert messages after a given line of the daily note instead of at the end",
            ),
        )
        .addToggle((toggle) => {
            toggle.setValue(plugin.settings.insert_after_heading).onChange(async (value) => {
                await plugin.applySettings((s) => {
                    s.insert_after_heading = value;
                });
                toggleVisibility(targetHeadingContainer, value);
            });
        });

    const targetHeadingContainer = containerEl.createDiv({
        cls: "tg-companion-conditional-fields",
    });
    toggleVisibility(targetHeadingContainer, plugin.settings.insert_after_heading);

    new Setting(targetHeadingContainer)
        .setName(tr("哪个标题", "Heading"))
        .setDesc(
            tr(
                "消息会插在这一行后面，比如 ## Inbox；要和日记里那一行一模一样",
                "Messages go after this line, e.g. ## Inbox. It must match the line in the note exactly",
            ),
        )
        .addText((text) => {
            text.setPlaceholder("## Inbox")
                .setValue(plugin.settings.target_heading)
                .onChange(async (value) => {
                    await plugin.applySettings((s) => {
                        s.target_heading = value || "## Inbox";
                    });
                });
        });
}
