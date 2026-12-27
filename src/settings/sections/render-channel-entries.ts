import type TelegramCompanionPlugin from "../../plugin/telegram-companion-plugin";
import { tr } from "../../localization/select-interface-language";

export function renderChannelEntries(el: HTMLElement, plugin: TelegramCompanionPlugin): void {
    const grid = el.createDiv({ cls: "tg-companion-channel-grid" });

    const tgCard = grid.createDiv({ cls: "tg-companion-channel-card" });
    tgCard.createDiv({
        cls: "tg-companion-channel-card-title",
        text: plugin.settings.token
            ? tr("Telegram · 已配置", "Telegram · Configured")
            : tr("Telegram · 待配置", "Telegram · Setup needed"),
    });
    tgCard.createDiv({
        cls: "tg-companion-channel-card-desc",
        text: tr(
            "当前主力入口，支持长轮询、语音收发、螺旋图发送、防转发保护与交互按钮。",
            "Active entry channel with long polling, voice messages, spiral images, content protection, and buttons.",
        ),
    });

    const futureCard = grid.createDiv({ cls: "tg-companion-channel-card" });
    futureCard.createDiv({
        cls: "tg-companion-channel-card-title",
        text: tr("多入口通道已就绪", "Multi-channel ready"),
    });
    futureCard.createDiv({
        cls: "tg-companion-channel-card-desc",
        text: tr(
            "命令菜单、富文本与交互按钮已抽象为统一通道契约，后续可平滑接入飞书机器人等平台。",
            "Commands, rich blocks, and action tickets share a unified channel contract for future Feishu/Lark adapters.",
        ),
    });
}
