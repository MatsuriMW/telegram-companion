import type { App } from "obsidian";
import type { ActionButton, OutboundMessage, RichBlock } from "../channels/channel-contract";
import {
    bulletList,
    divider,
    footnote,
    heading,
    paragraph,
    richMessage,
} from "../channels/rich-message";
import { readAgentDeckLive } from "../integrations/agent-deck/agent-deck-plugin";
import {
    readSpiralPomodoro,
    readSpiralSnapshot,
    renderSpiralImage,
    spiralPlugin,
} from "../integrations/nautilus-spiral";
import { notifyPlugin } from "../integrations/nautilus-notify";
import { tr } from "../localization/select-interface-language";

function fmtMinutes(min: number | undefined): string {
    if (typeof min !== "number" || !Number.isFinite(min) || min <= 0) return "0m";
    const h = Math.floor(min / 60);
    const m = Math.round(min % 60);
    if (h > 0 && m > 0) return `${h}h${m}m`;
    if (h > 0) return `${h}h`;
    return `${m}m`;
}

function splitTrailingFooter(html: string): { body: string; footer: string | null } {
    const lines = html.split("\n");
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    if (!lines.length) return { body: "", footer: null };
    const last = lines[lines.length - 1].trim();
    const unwrapped = last.replace(/^<i>([\s\S]*)<\/i>$/i, "$1").trim();
    if (unwrapped.startsWith("💬")) {
        lines.pop();
        while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
        return { body: lines.join("\n"), footer: unwrapped };
    }
    return { body: lines.join("\n"), footer: null };
}

export interface NowResponseResult {
    message: OutboundMessage;
    rawHtml?: string;
}

export async function buildNowResponse(
    app: App,
    opts: { showAgentDeck: boolean },
): Promise<NowResponseResult> {
    const naut = spiralPlugin(app);
    const deck = opts.showAgentDeck ? readAgentDeckLive(app, 12) : null;
    const pomo = naut ? readSpiralPomodoro(app) : null;

    if (!naut && !deck) {
        return {
            message: richMessage([
                paragraph(
                    tr(
                        "当前没有可用的螺旋日程或 Agent Deck 实时数据。安装并启用对应插件后再发 /now。",
                        "No live Nautilus Spiral or Agent Deck data available yet. Enable either integration and try /now again.",
                    ),
                ),
            ]),
        };
    }

    const blocks: RichBlock[] = [];
    const attachments: { kind: "image"; bytes: Uint8Array; mime: string; filename: string }[] = [];
    let usedTelegramReport = false;
    let deferredFooter: string | null = null;

    if (naut?.telegramReport) {
        usedTelegramReport = true;
        const html = await naut.telegramReport();
        const png = await renderSpiralImage(app, 0, 1080);
        if (png) {
            attachments.push({
                kind: "image",
                bytes: png,
                mime: "image/png",
                filename: "spiral.png",
            });
        }
        if (!deck && !pomo) {
            if (!png) {
                return { message: richMessage([paragraph(html)]), rawHtml: html };
            }
            return { message: richMessage([paragraph(html)], { attachments }) };
        }
        const split = splitTrailingFooter(html);
        deferredFooter = split.footer;
        if (split.body) blocks.push(paragraph(split.body));
    } else if (naut) {
        const snap = await readSpiralSnapshot(app);
        blocks.push(heading(tr("今天的螺旋日程", "Today's spiral schedule"), "🌀"));
        if (snap?.main) {
            blocks.push(
                paragraph(
                    tr(
                        `主线进度：${snap.main.done}/${snap.main.total}`,
                        `Main tasks: ${snap.main.done}/${snap.main.total}`,
                    ),
                ),
            );
        }
        if (snap?.capacity?.available !== undefined) {
            blocks.push(
                paragraph(
                    tr(
                        `剩余可排：${fmtMinutes(snap.capacity.available)} ${snap.capacity.status?.label ? `· ${snap.capacity.status.label}` : ""}`,
                        `Available: ${fmtMinutes(snap.capacity.available)} ${snap.capacity.status?.label ? `· ${snap.capacity.status.label}` : ""}`,
                    ),
                ),
            );
        }
        if (!snap && naut.capacityText) {
            blocks.push(paragraph(await naut.capacityText()));
        }
    }

    if (pomo) {
        blocks.push(
            paragraph(
                tr(
                    `🍅 正在专注：**${pomo.label}**（剩 ${pomo.remainingMin} 分钟）`,
                    `🍅 Focusing on **${pomo.label}** (${pomo.remainingMin} min left)`,
                ),
            ),
        );
    }

    if (deck) {
        if (blocks.length) blocks.push(divider());
        const items: string[] = [];
        if (deck.usage && !usedTelegramReport) items.push(deck.usage);
        const stateBits: string[] = [];
        if (deck.running) stateBits.push(tr(`${deck.running} 个在跑`, `${deck.running} running`));
        if (deck.waiting) stateBits.push(tr(`${deck.waiting} 个等你`, `${deck.waiting} waiting`));
        if (stateBits.length) items.push(stateBits.join(" · "));
        const projects = (deck.projectGroups ?? []).slice(0, 4);
        for (const g of projects) {
            if (!g.name) continue;
            const flags: string[] = [];
            if (g.running) flags.push(tr(`${g.running}跑`, `${g.running} run`));
            if (g.waiting) flags.push(tr(`${g.waiting}等`, `${g.waiting} wait`));
            if (g.issue) flags.push(tr(`${g.issue}异常`, `${g.issue} issue`));
            items.push(`· **${g.name}**${flags.length ? ` (${flags.join("/")})` : ""}`);
        }
        blocks.push(
            bulletList(
                items.length
                    ? items
                    : [tr("当前没有活跃的 Agent 会话。", "No active agent sessions right now.")],
                tr("🤖 此刻 Agent", "🤖 Live agents"),
            ),
        );
    }

    if (deferredFooter) {
        blocks.push(footnote(deferredFooter));
    }

    const actions: ActionButton[][] = [];
    if (notifyPlugin(app)) {
        actions.push([
            { label: tr("🐢 看拖延项", "🐢 Stale tasks"), actionId: "co|nav|stale" },
            { label: tr("🃏 看闪卡", "🃏 Due cards"), actionId: "co|nav|cards" },
        ]);
    }

    return {
        message: richMessage(blocks, {
            actions,
            attachments,
            options: { protectContent: opts.showAgentDeck && !!deck },
        }),
    };
}
