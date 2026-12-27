import { Setting } from "obsidian";
import type TelegramCompanionPlugin from "../../plugin/telegram-companion-plugin";
import { toggleVisibility } from "../conditional-fields";
import { agentDeckPlugin } from "../../integrations/agent-deck/agent-deck-plugin";
import { spiralPlugin } from "../../integrations/nautilus-spiral";
import { notifyPlugin } from "../../integrations/nautilus-notify";
import { tr } from "../../localization/select-interface-language";

function addSourcePill(container: HTMLElement, label: string, detected: boolean): void {
    const cls = detected
        ? "tg-companion-source-pill tg-companion-source-pill-active"
        : "tg-companion-source-pill";
    container.createSpan({
        cls,
        text: `${detected ? "✅" : "○"} ${label}`,
    });
}

export function renderContextSources(el: HTMLElement, plugin: TelegramCompanionPlugin): void {
    const bridge = plugin.settings.contextBridge;
    const hasDeck = !!agentDeckPlugin(plugin.app);
    const hasSpiral = !!spiralPlugin(plugin.app);
    const hasNotify = !!notifyPlugin(plugin.app);

    const pills = el.createDiv({ cls: "tg-companion-source-pills" });
    addSourcePill(
        pills,
        hasDeck
            ? tr("Agent Deck 已就绪", "Agent Deck detected")
            : tr("Agent Deck 未安装", "Agent Deck not installed"),
        hasDeck,
    );
    addSourcePill(
        pills,
        hasSpiral
            ? tr("螺旋日程已就绪", "Nautilus Spiral detected")
            : tr("螺旋日程未安装", "Nautilus Spiral not installed"),
        hasSpiral,
    );
    addSourcePill(
        pills,
        hasNotify
            ? tr("任务提醒已就绪", "Reminders detected")
            : tr("任务提醒未安装", "Reminders not installed"),
        hasNotify,
    );

    const save = () => plugin.applySettings(undefined, { syncMenu: true });

    const deckSub = el.createDiv({ cls: "tg-companion-conditional-fields" });

    new Setting(el)
        .setName(tr("同宿主直连 Agent Deck（只读）", "Direct read-only Agent Deck link"))
        .setDesc(
            tr(
                "直接读取会话状态、长期记忆与交接检查点。强制跳过私密笔记、排除目录与待审提案，绝不写回或远程派发。",
                "Reads live sessions, confirmed memories, and handoffs. Strictly skips private notes, excluded folders, and unreviewed proposals.",
            ),
        )
        .addToggle((t) =>
            t.setValue(bridge.agentDeck).onChange(async (value) => {
                bridge.agentDeck = value;
                toggleVisibility(deckSub, value);
                await save();
            }),
        );

    el.appendChild(deckSub);

    new Setting(deckSub)
        .setName(tr("Agent Deck 记忆范围", "Agent Deck memory scope"))
        .setDesc(
            tr(
                "「全部非私密已确认」排除 private 与待审提案；「仅共享记忆层」只读共享记忆目录。",
                "“Confirmed non-private” skips private and proposed entries; “Shared only” reads only the shared memory folder.",
            ),
        )
        .addDropdown((d) =>
            d
                .addOption("all", tr("全部非私密已确认", "All confirmed non-private"))
                .addOption("shared", tr("仅共享记忆层", "Shared memory only"))
                .setValue(bridge.agentDeckScope)
                .onChange(async (value) => {
                    bridge.agentDeckScope = value === "shared" ? "shared" : "all";
                    await save();
                }),
        );

    new Setting(deckSub)
        .setName(tr("对话中带入 Agent Deck 精华", "Include Agent Deck context in chat"))
        .setDesc(
            tr(
                "在 /chat 中附带今日协作概览和最多 3 条相关已确认记忆（硬预算 900 字内）。",
                "Adds today's agent summary and up to 3 relevant confirmed memories in /chat (capped within 900 chars).",
            ),
        )
        .addToggle((t) =>
            t.setValue(bridge.agentDeckInChat).onChange(async (value) => {
                bridge.agentDeckInChat = value;
                await save();
            }),
        );

    new Setting(deckSub)
        .setName(tr("小结中带入 Agent Deck 产出", "Include Agent Deck output in summary"))
        .setDesc(
            tr(
                "在 /summary 中附带今日协作时长、Token 与 Pin 关键结论（硬预算 1200 字内）。",
                "Adds today's collaboration time, tokens, and pinned conclusions in /summary (capped within 1200 chars).",
            ),
        )
        .addToggle((t) =>
            t.setValue(bridge.agentDeckInSummary).onChange(async (value) => {
                bridge.agentDeckInSummary = value;
                await save();
            }),
        );

    toggleVisibility(deckSub, bridge.agentDeck);

    new Setting(el)
        .setName(tr("对话中带入螺旋日程", "Include Nautilus Spiral in chat"))
        .setDesc(
            tr(
                "在 /chat 中附带剩余可排时间、主线进度与当前番茄钟。",
                "Adds remaining capacity, main-task progress, and active Pomodoro in /chat.",
            ),
        )
        .addToggle((t) =>
            t.setValue(bridge.spiralInChat).onChange(async (value) => {
                bridge.spiralInChat = value;
                await save();
            }),
        );

    new Setting(el)
        .setName(tr("小结中带入螺旋日程", "Include Nautilus Spiral in summary"))
        .setDesc(
            tr(
                "在 /summary 中附带主线完成度、时间状态与预计偏差。",
                "Adds main-task completion, day status, and estimate accuracy in /summary.",
            ),
        )
        .addToggle((t) =>
            t.setValue(bridge.spiralInSummary).onChange(async (value) => {
                bridge.spiralInSummary = value;
                await save();
            }),
        );
}
