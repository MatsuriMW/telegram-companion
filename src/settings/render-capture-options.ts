import type TGInbox from "../plugin/telegram-companion-plugin";
import { renderVaultSyncOptions } from "./render-vault-sync-options";
import { renderJournalDayOptions } from "./render-journal-day-options";
import { renderNoteDestination } from "./render-note-destination";
import { renderMarkdownOptions } from "./render-markdown-options";
import { renderNotePlacement } from "./render-note-placement";
import { renderMessageTemplate } from "./render-message-template";
import { renderAttachmentOptions } from "./render-attachment-options";
import type { ActionAfterReception } from "./plugin-settings";
import { renderCustomCommands } from "./render-command-editor";
import { tr } from "../localization/select-interface-language";
import { Setting } from "obsidian";

export function renderCaptureOptions(
    containerEl: HTMLElement,
    plugin: TGInbox,
    redraw: () => void,
) {
    new Setting(containerEl).setName(tr("消息怎么记", "How messages are saved")).setHeading();

    renderAttachmentOptions(containerEl, plugin);
    renderMessageTemplate(containerEl, plugin);
    new Setting(containerEl)
        .setName(tr("收到以后", "After a message is saved"))
        .setDesc(
            tr(
                "消息记好以后怎么示意。「删除消息」需要机器人有相应权限（在频道或群里要是管理员）",
                "How the bot shows a message was saved. Deleting needs permission (in channels and groups the bot must be an admin)",
            ),
        )
        .addDropdown((dropdown) => {
            dropdown
                .addOption("react", tr("点一个 ❤", "React with ❤"))
                .addOption("delete", tr("删除消息", "Delete the message"))
                .setValue(plugin.settings.action_after_reception)
                .onChange(async (value: ActionAfterReception) => {
                    plugin.settings.action_after_reception = value;
                    await plugin.saveSettings();
                });
        });

    renderCustomCommands(containerEl, plugin, redraw);

    new Setting(containerEl).setName(tr("进阶", "Advanced")).setHeading();

    renderNotePlacement(containerEl, plugin);
    new Setting(containerEl)
        .setName(tr("启动时不自动收消息", "Don't fetch messages on startup"))
        .setDesc(
            tr(
                "打开以后要自己运行命令「启动机器人」或「收一次消息」才会收。两台设备都装了这个插件时，可以在其中一台打开",
                "Messages are only fetched when you run “Start the bot” or “Fetch messages once”. Useful on one of two devices that both have the plugin",
            ),
        )
        .addToggle((toggle) => {
            toggle.setValue(plugin.settings.disable_auto_reception).onChange(async (value) => {
                plugin.settings.disable_auto_reception = value;
                await plugin.saveSettings();
            });
        });

    renderMarkdownOptions(containerEl, plugin);
    renderNoteDestination(containerEl, plugin);
    renderJournalDayOptions(containerEl, plugin);
    renderVaultSyncOptions(containerEl, plugin);
    new Setting(containerEl)
        .setName(tr("记成列表项", "Save as list items"))
        .setDesc(
            tr(
                "消息里每一行顶格的文字都变成一个列表项（前面加「- 」），图片挂在配文下面。本来就是列表的行（•、·、1、、① 这类写法也算）沿用它自己的标志和缩进层级，不再多加一层。转发来的文章里有「# 标题」的话，标题变成一个列表项，下面的内容都缩进一格挂在它下面（## 再往里挂一层）。日记是大纲式写法的话打开",
                "Each top-level line of a message becomes a list item (“- ”), with pictures under their caption. Lines that already are list items (•, ·, 1., ① and the like) keep their own marker and depth. A “# heading” becomes an item with everything under it indented one level (## one level deeper). Turn on if your daily notes are outlines",
            ),
        )
        .addToggle((toggle) =>
            toggle.setValue(plugin.settings.as_list_items).onChange(async (value) => {
                plugin.settings.as_list_items = value;
                await plugin.saveSettings();
            }),
        );

    new Setting(containerEl)
        .setName(tr("记下收到的时刻", "Stamp the arrival time"))
        .setDesc(
            tr(
                "每条消息的第一行前面加上收到的时刻（**14:05**）。todo / doing / done 这类任务行不加，它们有自己的时间；已经以时间开头的也不加",
                "Put the time a message arrived (**14:05**) in front of its first line. Not added to todo / doing / done task lines, which have their own times, or to lines that already start with a time",
            ),
        )
        .addToggle((toggle) =>
            toggle.setValue(plugin.settings.stamp_time).onChange(async (value) => {
                plugin.settings.stamp_time = value;
                await plugin.saveSettings();
            }),
        );

    new Setting(containerEl)
        .setName(tr("转发来的消息挂一个标签", "Tag forwarded messages"))
        .setDesc(
            tr(
                "转发的消息是别人的话：在它第一行末尾挂上这个标签（比如 #摘录），留空就不挂",
                "Forwarded messages are someone else's words: add this tag (e.g. #quote) to the end of their first line. Leave empty for none",
            ),
        )
        .addText((text) =>
            text.setValue(plugin.settings.forward_tag).onChange(async (value) => {
                plugin.settings.forward_tag = value.trim();
                await plugin.saveSettings();
            }),
        );
}
