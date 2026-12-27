import type TelegramCompanionPlugin from "../../plugin/telegram-companion-plugin";
import { tr } from "../../localization/select-interface-language";
import { MarkdownRenderer, type Component } from "obsidian";

export function renderPersonalGuide(
    containerEl: HTMLElement,
    plugin: TelegramCompanionPlugin,
    component: Component,
) {
    // ---- 说明
    const help = containerEl.createDiv({ cls: "tg-companion-guide-links" });
    help.createSpan({
        text: tr(
            "发「帮助」或 /help 看指令表；发 /me 看当前状态并点按钮切换模式、模型或人设。完整说明和上手指南见 ",
            "Send /help for commands, or /me to view your status and switch mode, model, or persona with buttons. Full docs and getting-started guide: ",
        ),
    });
    help.createEl("a", { text: "README", href: "https://github.com/MatsuriMW/telegram-companion" });
    help.createSpan({
        text: tr(
            "。基于 icealtria 的 Telegram Inbox 修改，感谢原作者。",
            ". Based on icealtria's Telegram Inbox, with thanks.",
        ),
    });
    // 插件目录里放一份 guide.md（自己的用法备忘），会显示在这里
    const guidePath = `${plugin.manifest.dir}/guide.md`;
    void plugin.app.vault.adapter.exists(guidePath).then(async (ok) => {
        if (!ok) return;
        const guide = containerEl.createEl("details", { cls: "tg-companion-guide" });
        guide.createEl("summary", {
            text: tr("📮 我的使用说明（guide.md）", "📮 My notes (guide.md)"),
        });
        const body = guide.createDiv();
        await MarkdownRenderer.render(
            plugin.app,
            await plugin.app.vault.adapter.read(guidePath),
            body,
            "",
            component,
        );
    });
}
