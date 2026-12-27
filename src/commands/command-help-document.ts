import type { ChannelCapabilities, OutboundMessage, RichBlock } from "../channels/channel-contract";
import { bulletList, footnote, heading, paragraph, richMessage } from "../channels/rich-message";
import {
    COMMAND_GROUP_ORDER,
    DEFAULT_CHANNEL_CAPABILITIES,
    commandCatalog,
    commandGroupLabel,
    type CommandAvailability,
} from "./command-catalog";
import { describeCustomCommand } from "./custom-command-menu";
import type { CustomCommand } from "./custom-command";
import { splitTriggers, triggerWords } from "./trigger-words";
import { isZh, tr } from "../localization/select-interface-language";

export interface HelpDocumentInput {
    availability: CommandAvailability;
    capabilities?: ChannelCapabilities;
    mascot?: string;
    customCommands?: CustomCommand[];
    quipsOn?: boolean;
    quipWords?: string[];
}

export function buildHelpDocument(input: HelpDocumentInput): OutboundMessage {
    const a = input.availability;
    const caps = input.capabilities ?? DEFAULT_CHANNEL_CAPABILITIES;
    const icon = input.mascot || "📮";
    const minimal =
        !a.companion && !a.spiral && !a.agentDeck && !a.notify && !a.journalRecall && !a.assess;

    const blocks: RichBlock[] = [
        heading(tr("我能帮你做什么", "What I can do"), minimal ? "📮" : icon),
        paragraph(
            tr(
                "平时直接发文字、图片、链接或语音，默认记进今天日记。",
                "Send any text, photo, link, or voice note and I'll save it to today's note.",
            ),
        ),
    ];

    if (minimal) {
        blocks.push(
            bulletList([
                tr(
                    "`/todo 内容` — 记一条待办（如 `/todo 买牛奶`）",
                    "`/todo <text>` — Add a to-do (e.g. `/todo Buy milk`)",
                ),
                tr("`/help` — 查看说明", "`/help` — Show help"),
            ]),
        );
    } else {
        const catalog = commandCatalog().filter((spec) => spec.visible(a, caps));
        for (const group of COMMAND_GROUP_ORDER) {
            const items = catalog.filter((spec) => spec.group === group);
            if (!items.length) continue;
            const lines = items.map((spec) => {
                const hint = isZh() && spec.zhHint ? ` (${spec.zhHint()})` : "";
                return `\`${spec.helpUsage()}\`${hint} — ${spec.helpDescription(a)}`;
            });
            blocks.push(bulletList(lines, `━━ ${commandGroupLabel(group)} ━━`));
        }
    }

    const customLines = (input.customCommands ?? []).flatMap((cmd) => {
        const first = triggerWords(cmd.words)[0];
        return first ? [`\`${first}\` ${describeCustomCommand(cmd)}`] : [];
    });
    if (customLines.length) {
        blocks.push(bulletList(customLines, tr("🧩 你自己设的命令", "🧩 Your own commands")));
    }

    if (isZh() && a.companion) {
        const tips: string[] = [
            "日常口令：对话里加「记 内容」顺手记进日记；作息可发「睡了」（收工+小结）。",
        ];
        if (a.spiral) tips.push("螺旋作息：「起了」「去吃饭了」「去锻炼了」「午睡」「回来了」。");
        if (input.quipsOn && input.quipWords?.length) {
            const sample = input.quipWords
                .flatMap((w) => splitTriggers(w).slice(0, 1))
                .filter(Boolean)
                .slice(0, 4);
            if (sample.length) tips.push(`随时可用：${sample.join(" / ")}。`);
        }
        blocks.push(footnote(`💡 ${tips.join("")}`));
    }

    return richMessage(blocks);
}
