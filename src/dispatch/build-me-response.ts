import { moment } from "obsidian";
import type { ActionButton, OutboundMessage, RichBlock } from "../channels/channel-contract";
import { bulletList, footnote, heading, paragraph, richMessage } from "../channels/rich-message";
import { readAgentDeckMemories } from "../integrations/agent-deck/read-agent-deck-memories";
import { backendLabel, fallbackLabel } from "../models/model-backends";
import { tr } from "../localization/select-interface-language";
import type { CommandContext } from "./command-availability";

function formatPreferenceLine(title: string, text: string, max = 80): string {
    const cleanTitle = title.trim();
    const cleanText = text.trim();
    let merged = cleanText;
    if (cleanTitle) {
        if (!cleanText || cleanTitle.toLowerCase().includes(cleanText.toLowerCase())) {
            merged = cleanTitle;
        } else if (!cleanText.toLowerCase().includes(cleanTitle.toLowerCase())) {
            merged = `${cleanTitle}：${cleanText}`;
        }
    }
    const chars = Array.from(merged.replace(/\s+/g, " ").trim());
    const clipped =
        chars.length > max ? chars.slice(0, max).join("").trimEnd() + "…" : chars.join("");
    return `· ${clipped}`;
}

export async function buildMeResponse(
    plugin: CommandContext,
    isPrivate: boolean,
): Promise<OutboundMessage> {
    const co = plugin.companion;
    const active = co.chat.chatActive();
    const modeLabel =
        active && co.state.chat?.voice
            ? tr("语音对话模式", "Voice chat mode")
            : active
              ? tr("对话模式", "Chat mode")
              : tr("记录模式", "Record mode");
    const fb = fallbackLabel(co.cfg);
    const curPersona = co.persona.personaFile()?.basename ?? tr("默认", "Default");
    const recent = co.note.recentLines(await co.note.profileText());
    const when = co.state.profileUpdatedAt
        ? moment(co.state.profileUpdatedAt).format(tr("M月D日", "MMM D"))
        : "";

    const blocks: RichBlock[] = [
        heading(tr("我的档案与设置", "Profile & settings"), "🪞"),
        bulletList([
            tr(`当前模式：**${modeLabel}**`, `Mode: **${modeLabel}**`),
            tr(
                `当前模型：**${backendLabel(co.cfg)}**${fb ? `（备用：${fb}）` : ""}`,
                `Model: **${backendLabel(co.cfg)}**${fb ? ` (fallback: ${fb})` : ""}`,
            ),
            tr(`当前人设：**${curPersona}**`, `Persona: **${curPersona}**`),
        ]),
    ];

    if (recent.length) {
        blocks.push(
            bulletList(
                recent.slice(0, 6),
                tr(
                    `近况摘要${when ? `（${when}更新）` : ""}`,
                    `Recent notes${when ? ` (updated ${when})` : ""}`,
                ),
            ),
        );
    } else {
        blocks.push(
            paragraph(
                tr(
                    "还没整理过你的近况，点下方「更新画像」我现在就看一遍。",
                    "No recent summary yet. Tap “Update profile” below to run one now.",
                ),
            ),
        );
    }

    if (isPrivate && plugin.settings.contextBridge.agentDeck) {
        const mem = await readAgentDeckMemories(plugin.app, {
            scope: plugin.settings.contextBridge.agentDeckScope,
            excluded: plugin.settings.privateTools.excluded,
            limit: 3,
        });
        if (mem.staticHighlights.length) {
            blocks.push(
                bulletList(
                    mem.staticHighlights.map((m) =>
                        formatPreferenceLine(m.title || m.kind, m.text, 80),
                    ),
                    tr("Agent Deck 常驻偏好", "Agent Deck preferences"),
                ),
            );
        }
    }

    blocks.push(
        footnote(tr("最近一次完整更新：", "Last full refresh: ") + co.profile.profileStatus()),
    );

    const actions: ActionButton[][] = [
        [
            { label: tr("🔄 更新画像", "🔄 Update profile"), actionId: "co|me|refresh" },
            { label: tr("🧠 切模型", "🧠 Model"), actionId: "co|me|model" },
        ],
        [
            { label: tr("🎭 切人设", "🎭 Persona"), actionId: "co|me|persona" },
            { label: tr("🔀 切模式", "🔀 Toggle mode"), actionId: "co|me|mode" },
        ],
    ];

    return richMessage(blocks, {
        actions,
        options: { protectContent: isPrivate },
    });
}
