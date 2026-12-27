import type TelegramCompanionPlugin from "../../plugin/telegram-companion-plugin";
import { tr } from "../../localization/select-interface-language";
import { type Component, Setting } from "obsidian";

const BOT_TOKEN_SHAPE = /^\d{6,}:[A-Za-z0-9_-]{25,}$/;

export function renderTelegramConnection(
    containerEl: HTMLElement,
    plugin: TelegramCompanionPlugin,
    statusEl: HTMLElement,
    drawSetup: () => void,
    scope?: Component,
) {
    let connectTimer: number | undefined;
    let disposed = false;
    let changeSeq = 0;
    const clearConnectTimer = () => {
        if (connectTimer !== undefined) {
            window.clearTimeout(connectTimer);
            connectTimer = undefined;
        }
    };
    scope?.register(() => {
        disposed = true;
        changeSeq++;
        clearConnectTimer();
    });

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
                    const ticket = ++changeSeq;
                    clearConnectTimer();
                    const trimmed = value.trim();
                    await plugin.applySettings((s) => {
                        s.token = value;
                    });
                    if (disposed || ticket !== changeSeq) return;
                    if (!trimmed) {
                        statusEl.setText(tr("❌ 没连上", "❌ Not connected"));
                        void plugin.stopBot();
                        return;
                    }
                    if (BOT_TOKEN_SHAPE.test(trimmed)) {
                        statusEl.setText(tr("⏳ 正在连接……", "⏳ Connecting…"));
                        connectTimer = window.setTimeout(() => {
                            connectTimer = undefined;
                            if (!disposed) void plugin.initBot();
                        }, 800);
                    }
                });
        })
        .addButton((button) => {
            button.setButtonText(tr("重启", "Restart")).onClick(() => {
                changeSeq++;
                clearConnectTimer();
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
                    await plugin.applySettings((s) => {
                        s.allow_users = value
                            .split(",")
                            .map((x) => x.trim())
                            .filter(Boolean);
                        if (!s.allow_users.includes(s.privateTools.userId))
                            s.privateTools.userId = "";
                        if (!s.allow_users.includes(String(s.owner_chat_id)))
                            delete s.owner_chat_id;
                        if (s.allow_users.length === 0 && !plugin.pairing.code) {
                            plugin.pairing.renew();
                        }
                    });
                    drawSetup();
                }),
        );
}
