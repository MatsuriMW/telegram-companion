import type { App } from "obsidian";
import { readAgentDeckLive } from "./agent-deck/agent-deck-plugin";
import { readAgentDeckMemories, type AgentDeckScope } from "./agent-deck/read-agent-deck-memories";
import { extractPinnedConclusions } from "./agent-deck/read-agent-deck-handoffs";
import {
    formatSpiralReviewSummary,
    readSpiralPomodoro,
    readSpiralReview,
    readSpiralSnapshot,
    spiralPlugin,
} from "./nautilus-spiral";

export interface ContextBridgePolicy {
    agentDeck: boolean;
    agentDeckScope: AgentDeckScope;
    agentDeckInChat: boolean;
    agentDeckInSummary: boolean;
    spiralInChat: boolean;
    spiralInSummary: boolean;
}

export const CHAT_BRIDGE_BUDGET = 900;
export const SUMMARY_BRIDGE_BUDGET = 1200;

function trimToBudget(parts: string[], budget: number): string {
    const kept: string[] = [];
    let len = 0;
    for (const part of parts) {
        const clean = part.trim();
        if (!clean) continue;
        const add = clean.length + (kept.length ? 1 : 0);
        if (len + add > budget) {
            const room = budget - len - (kept.length ? 1 : 0);
            if (room > 20) kept.push(clean.slice(0, room - 1) + "…");
            break;
        }
        kept.push(clean);
        len += add;
    }
    return kept.join("\n");
}

function fmtMinutes(min: number | undefined): string {
    if (typeof min !== "number" || !Number.isFinite(min) || min <= 0) return "0m";
    const h = Math.floor(min / 60);
    const m = Math.round(min % 60);
    if (h > 0 && m > 0) return `${h}h${m}m`;
    if (h > 0) return `${h}h`;
    return `${m}m`;
}

function queryTerms(text: string): string[] {
    return text
        .toLowerCase()
        .split(/[\s,，。.!！？?、:：;；/]+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 2)
        .slice(0, 6);
}

export async function collectChatBridgeContext(
    app: App,
    policy: ContextBridgePolicy,
    userMessage: string,
    excluded = "",
): Promise<string> {
    const lines: string[] = [];

    if (policy.spiralInChat && spiralPlugin(app)) {
        const snap = await readSpiralSnapshot(app);
        const pomo = readSpiralPomodoro(app);
        if (snap) {
            const cap = snap.capacity;
            const status = cap?.status?.label ? ` · ${cap.status.label}` : "";
            const avail =
                cap?.available !== undefined
                    ? `剩余可排 ${fmtMinutes(cap.available)}${status}`
                    : "";
            const doing = snap.doing?.length
                ? `正在做：${snap.doing
                      .map((d) => d.label)
                      .slice(0, 2)
                      .join("、")}`
                : "";
            const main = snap.main ? `主线 ${snap.main.done}/${snap.main.total}` : "";
            const seg = [avail, main, doing].filter(Boolean).join(" | ");
            if (seg) lines.push(`螺旋日程：${seg}`);
        }
        if (pomo) {
            lines.push(`番茄钟：正在专注「${pomo.label}」（剩 ${pomo.remainingMin} 分钟）`);
        }
    }

    if (policy.agentDeck) {
        if (policy.agentDeckInChat) {
            const live = readAgentDeckLive(app, 12);
            if (live) {
                const projects = (live.projectGroups ?? [])
                    .map((g) => g.name)
                    .filter((n): n is string => !!n)
                    .slice(0, 3);
                const bits: string[] = [];
                if (live.usage) bits.push(live.usage);
                if (projects.length) bits.push(`活跃项目：${projects.join("、")}`);
                if (live.running) bits.push(`${live.running} 个在跑`);
                if (live.waiting) bits.push(`${live.waiting} 个等你`);
                if (bits.length) lines.push(`Agent Deck：${bits.join(" · ")}`);
            }

            const mem = await readAgentDeckMemories(app, {
                scope: policy.agentDeckScope,
                excluded,
                terms: queryTerms(userMessage),
                limit: 3,
            });
            const picked = mem.hits.length ? mem.hits : mem.staticHighlights;
            if (picked.length) {
                lines.push("相关已确认记忆（背景理解，不要主动逐条复述）：");
                for (const item of picked.slice(0, 3)) {
                    const snippet = Array.from(item.text).slice(0, 120).join("");
                    lines.push(`- ${item.title || item.kind}：${snippet}`);
                }
            }
        }
    }

    return trimToBudget(lines, CHAT_BRIDGE_BUDGET);
}

export async function collectSummaryBridgeContext(
    app: App,
    policy: ContextBridgePolicy,
    journalText: string,
): Promise<string> {
    const lines: string[] = [];

    if (policy.spiralInSummary && spiralPlugin(app)) {
        const snap = await readSpiralSnapshot(app);
        const review = readSpiralReview(app);
        if (snap?.main) {
            lines.push(`螺旋日程主线：${snap.main.done}/${snap.main.total}`);
        }
        if (snap?.capacity?.status?.label) {
            lines.push(`今日时间状态：${snap.capacity.status.label}`);
        }
        const reviewSummary = formatSpiralReviewSummary(review);
        if (reviewSummary) {
            lines.push(`预计与实际：${reviewSummary}`);
        }
    }

    if (policy.agentDeck && policy.agentDeckInSummary) {
        const live = readAgentDeckLive(app, 24);
        if (live) {
            const parts: string[] = [];
            if (live.usage) parts.push(live.usage);
            if (live.stats?.length) {
                for (const stat of live.stats.slice(0, 3)) {
                    parts.push(`${stat.label} ${stat.value}`);
                }
            }
            if (parts.length) lines.push(`Agent Deck 今日产出：${parts.join(" · ")}`);
            const projects = (live.projectGroups ?? [])
                .map((g) => g.name)
                .filter((n): n is string => !!n)
                .slice(0, 3);
            if (projects.length) lines.push(`活跃项目：${projects.join("、")}`);
        }
        const pinned = extractPinnedConclusions(journalText, 5);
        if (pinned.length) {
            lines.push("今日 Pin 关键结论：");
            for (const line of pinned) lines.push(`- ${line}`);
        }
    }

    return trimToBudget(lines, SUMMARY_BRIDGE_BUDGET);
}
