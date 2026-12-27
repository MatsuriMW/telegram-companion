import type TelegramCompanionPlugin from "../../plugin/telegram-companion-plugin";
import { getSyncStatus } from "../../integrations/wait-for-vault-sync";
import { tr } from "../../localization/select-interface-language";
import { Setting } from "obsidian";

export function renderVaultSyncOptions(containerEl: HTMLElement, plugin: TelegramCompanionPlugin) {
    const runAfterSyncSetting = new Setting(containerEl)
        .setName(tr("等同步完再启动", "Wait for sync"))
        .setDesc(
            tr(
                "启动时等 Obsidian 同步完成再开始收消息",
                "On startup, wait for sync to finish before fetching messages",
            ),
        )
        .addToggle((toggle) => {
            toggle.setValue(plugin.settings.run_after_sync).onChange(async (value) => {
                await plugin.applySettings((s) => {
                    s.run_after_sync = value;
                });
            });
        });

    const { obsidianSync, remotelySave, remotelySync } = getSyncStatus(plugin.app);
    if (!obsidianSync && !remotelySave && !remotelySync) {
        runAfterSyncSetting.setDesc(
            tr(
                "要装了 Obsidian Sync 或 Remotely 系列同步插件才能用",
                "Needs Obsidian Sync or a Remotely Save / Remotely Sync plugin",
            ),
        );
        runAfterSyncSetting.setDisabled(true);
        runAfterSyncSetting.setClass("tg-companion-disabled-field");
    }

    const syncStatusDiv = containerEl.createDiv({ cls: "tg-companion-vault-sync-status" });
    if (obsidianSync) {
        syncStatusDiv.createDiv({ text: tr("Obsidian Sync：已启用", "Obsidian Sync: on") });
    }
    if (remotelySave) {
        syncStatusDiv.createDiv({ text: tr("Remotely Save：已启用", "Remotely Save: on") });
    }
    if (remotelySync) {
        syncStatusDiv.createDiv({ text: tr("Remotely Sync：已启用", "Remotely Sync: on") });
    }
}
