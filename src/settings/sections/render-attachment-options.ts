import type TelegramCompanionPlugin from "../../plugin/telegram-companion-plugin";
import { toggleVisibility } from "../conditional-fields";
import { tr } from "../../localization/select-interface-language";
import { Setting } from "obsidian";

export function renderAttachmentOptions(containerEl: HTMLElement, plugin: TelegramCompanionPlugin) {
    new Setting(containerEl)
        .setName(tr("下载图片和文件", "Download pictures and files"))
        .setDesc(
            tr(
                "把消息里的图片、文件存进库里，并嵌进日记",
                "Save pictures and files from messages into the vault and embed them in the daily note",
            ),
        )
        .addToggle((toggle) =>
            toggle.setValue(plugin.settings.download_media).onChange(async (value) => {
                await plugin.applySettings((s) => {
                    s.download_media = value;
                });
                toggleVisibility(downloadDirContainer, value);
            }),
        );

    const downloadDirContainer = containerEl.createDiv({
        cls: "tg-companion-conditional-fields",
    });
    toggleVisibility(downloadDirContainer, plugin.settings.download_media);

    new Setting(downloadDirContainer)
        .setName(tr("存到哪个文件夹", "Folder"))
        .setDesc(tr("图片和文件存放的文件夹", "Where pictures and files are saved"))
        .addText((text) =>
            text
                .setPlaceholder(tr("文件夹路径", "Folder path"))
                .setValue(plugin.settings.download_dir)
                .onChange(async (value) => {
                    await plugin.applySettings((s) => {
                        s.download_dir = value;
                    });
                }),
        );

    new Setting(downloadDirContainer)
        .setName(tr("图片显示宽度", "Picture width"))
        .setDesc(
            tr(
                "嵌进日记的图片显示成原来的百分之几。100 = 不限制；50 = 原来的一半（按图片自己的宽度算，超过正文宽度的按正文宽度算）。只管新收到的图片",
                "Embedded pictures are shown at this percentage of their own width (capped at the line width). 100 leaves them as they are; 50 is half. Only affects new pictures",
            ),
        )
        .addSlider((slider) =>
            slider
                .setLimits(10, 100, 10)
                .setValue(plugin.settings.image_scale)
                .onChange(async (value) => {
                    await plugin.applySettings((s) => {
                        s.image_scale = value;
                    });
                }),
        );
}
