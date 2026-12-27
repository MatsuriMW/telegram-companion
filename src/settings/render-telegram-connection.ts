import type TelegramCompanionPlugin from "../plugin/telegram-companion-plugin";
import { tr } from "../localization/select-interface-language";
import { Setting } from "obsidian";

export function renderTelegramConnection(
    containerEl: HTMLElement,
    plugin: TelegramCompanionPlugin,
    statusEl: HTMLElement,
    drawSetup: () => void,
) {
    new Setting(containerEl)
        .setName("Bot token")
        .setDesc(
            tr(
                "在 Telegram 里找 @BotFather 建一个机器人，把它给你的 token 贴在这里",
                "Create a bot with @BotFather in Telegram and paste the token it gives you here",
            ),
        )
        .addText((text) => {
            text.inputEl.type = "password";
            text.setPlaceholder(tr("贴上 bot token", "Paste the bot token"))
                .setValue(plugin.settings.token)
                .onChange(async (value) => {
                    plugin.settings.token = value;
                    await plugin.saveSettings();
                });
        })
        .addButton((button) => {
            button.setButtonText(tr("重启", "Restart")).onClick(() => {
                void plugin.initBot();
                statusEl.setText(tr("正在重启……", "Restarting…"));
            });
        });

    new Setting(containerEl)
        .setName(tr("白名单", "Allowlist"))
        .setDesc(
            tr(
                "只处理这些人发来的消息。填 Telegram 用户名（不带 @）或数字 ID，多个用逗号隔开。空着的时候，用上面清单里的配对码就能把自己加进来。名单成员共享同一份对话和档案，请只添加可信账号。",
                "Only messages from these accounts are handled: Telegram usernames (without @) or numeric IDs, separated by commas. While it is empty, the pairing code in the checklist above adds you. Only add trusted accounts. They share one conversation and profile.",
            ),
        )
        .addText((text) =>
            text
                .setPlaceholder(tr("用户名或数字 ID", "Username or numeric ID"))
                .setValue(plugin.settings.allow_users.join(","))
                .onChange(async (value) => {
                    plugin.settings.allow_users = value
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean);
                    const tools = plugin.settings.privateTools;
                    if (!plugin.settings.allow_users.includes(tools.userId)) tools.userId = "";
                    plugin.bot?.queries.invalidate();
                    if (
                        !plugin.settings.allow_users.includes(String(plugin.settings.owner_chat_id))
                    )
                        delete plugin.settings.owner_chat_id;
                    if (plugin.settings.allow_users.length === 0 && !plugin.pairing.code) {
                        plugin.pairing.renew();
                    }
                    await plugin.saveSettings();
                    drawSetup();
                }),
        );
}
