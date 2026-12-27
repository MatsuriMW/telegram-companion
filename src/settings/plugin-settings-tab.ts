import { renderPrivateTools } from "./render-private-tools";
import type TelegramCompanionPlugin from "../plugin/telegram-companion-plugin";
import { renderCatchphraseEditor } from "./render-catchphrase-editor";
import { renderPersonaOptions } from "./render-persona-options";
import { renderPersonalGuide } from "./render-personal-guide";
import { renderModelOptions } from "./render-model-options";
import { renderVoiceOptions } from "./render-voice-options";
import { renderProfileOptions } from "./render-profile-options";
import { renderChatOptions } from "./render-chat-options";
import { companionControls } from "./companion-controls";
import { commandRecipes } from "../commands/command-recipes";
import { renderCustomCommands } from "./render-command-editor";
import { renderCaptureOptions, renderAdvancedCapture } from "./render-capture-options";
import { renderTelegramConnection } from "./render-telegram-connection";
import { renderSetupChecklist } from "./render-setup-checklist";
import { tr } from "../localization/select-interface-language";
import {
    type App,
    Component,
    PluginSettingTab,
    Setting,
    type SettingDefinitionBase,
} from "obsidian";

interface Section extends SettingDefinitionBase {
    render: (row: Setting) => () => void;
}

export class CompanionSettingTab extends PluginSettingTab {
    private cleanups = new Set<() => void>();
    constructor(
        app: App,
        private plugin: TelegramCompanionPlugin,
    ) {
        super(app, plugin);
    }

    getSettingDefinitions(): Section[] {
        const plugin = this.plugin;
        const section = (
            name: string,
            aliases: string[],
            draw: (el: HTMLElement, scope: Component, redraw: () => void) => void,
        ): Section => ({
            name,
            aliases,
            render: (row) => {
                const el = row.settingEl;
                row.setClass("tg-companion-section");

                const scope = new Component();
                scope.load();
                const dispose = () => {
                    if (this.cleanups.delete(dispose)) scope.unload();
                };
                this.cleanups.add(dispose);
                const redraw = () => {
                    if (!this.cleanups.has(dispose)) return;
                    el.empty();
                    new Setting(el).setName(name).setHeading();
                    draw(el, scope, redraw);
                };
                redraw();
                return dispose;
            },
        });
        function controls(render: (fields: ReturnType<typeof companionControls>) => void) {
            return (el: HTMLElement, _: Component, redraw: () => void) =>
                render(companionControls(el, plugin, redraw));
        }
        return [
            section(
                tr("机器人", "Bot"),
                ["Bot token", "Allowlist", "Pairing", "白名单", "配对码"],
                (el, scope) => {
                    const setup = el.createDiv();
                    const status = el.createDiv({ cls: "tg-companion-connection-status" });
                    let name: string | null = null;
                    let active = true;
                    scope.register(() => {
                        active = false;
                    });
                    const draw = () => renderSetupChecklist(setup, plugin, name, draw);
                    const refresh = async () => {
                        const bot = plugin.bot;
                        const info = await plugin.getBotInfo().catch(() => null);
                        if (!active || bot !== plugin.bot) return;
                        name = info?.username ?? null;
                        status.setText(
                            name
                                ? tr(`✅ 已连接 @${name}`, `✅ Connected @${name}`)
                                : tr("❌ 没连上", "❌ Not connected"),
                        );
                        draw();
                    };
                    draw();
                    renderTelegramConnection(el, plugin, status, draw);
                    void refresh();
                    scope.registerInterval(window.setInterval(() => void refresh(), 5000));
                },
            ),
            section(
                tr("消息怎么记", "How messages are saved"),
                ["Download", "Attachments", "图片", "附件", "模板", "Template", "删除", "Reaction"],
                (el) => renderCaptureOptions(el, plugin),
            ),
            section(
                tr("自定义命令", "Custom commands"),
                [
                    "Alias",
                    "命令",
                    "触发词",
                    "命令模板",
                    "Command templates",
                    ...[true, false].flatMap((zh) => commandRecipes(zh).map((c) => c.words)),
                ],
                (el, _, redraw) => renderCustomCommands(el, plugin, redraw),
            ),
            section(
                tr("私聊工具", "Private tools"),
                [
                    "recall",
                    "assess",
                    "reviewweek",
                    "reed",
                    "pending",
                    "决策",
                    "Agent Deck",
                    "Nowledge Mem",
                    "只读快照",
                    "Snapshot",
                ],
                (el) => renderPrivateTools(el, plugin),
            ),
            section(
                tr("进阶", "Advanced"),
                [
                    "日界时间",
                    "Day starts at",
                    "Sync",
                    "同步",
                    "Markdown",
                    "标题",
                    "Heading",
                    "笔记路径",
                    "Note path",
                    "列表",
                    "转发",
                    "时间戳",
                    "启动",
                    "自动收消息",
                ],
                (el) => renderAdvancedCapture(el, plugin),
            ),
            section(
                tr("陪伴", "Companion"),
                [
                    "Chat",
                    "对话",
                    "陪伴档案",
                    "Profile note",
                    "语言",
                    "Language",
                    "Mascot",
                    "小表情",
                ],
                controls(renderChatOptions),
            ),
            section(tr("人设", "Persona"), ["角色", "Character"], controls(renderPersonaOptions)),
            section(
                tr("口癖", "Catchphrases"),
                ["触发词", "Quick reply"],
                controls(renderCatchphraseEditor),
            ),
            section(
                tr("陪伴档案怎么更新", "Keeping the profile up to date"),
                ["周日", "近况", "补发", "参考笔记", "Weekly", "Resend", "Recently"],
                controls(renderProfileOptions),
            ),
            section(
                tr("语音回复", "Voice replies"),
                ["TTS", "配音命令", "Voice command"],
                controls(renderVoiceOptions),
            ),
            section(
                tr("背后的模型", "Model"),
                [
                    "Backend",
                    "Fallback",
                    "备用后端",
                    "Claude",
                    "OpenAI",
                    "Anthropic",
                    "API key",
                    "Ollama",
                ],
                controls(renderModelOptions),
            ),
            section(tr("使用说明", "Guide"), ["README", "Help"], (el, scope) =>
                renderPersonalGuide(el, plugin, scope),
            ),
        ];
    }

    // Obsidian before 1.13 calls display directly. Both hosts use the same section renderers.
    display() {
        this.hide();
        this.containerEl.empty();
        for (const def of this.getSettingDefinitions()) def.render(new Setting(this.containerEl));
    }
    hide() {
        for (const dispose of this.cleanups) dispose();
    }
}
