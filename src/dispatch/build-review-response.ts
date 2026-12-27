import type { ActionButton, OutboundMessage, RichBlock } from "../channels/channel-contract";
import { bulletList, heading, paragraph, richMessage } from "../channels/rich-message";
import {
    readAgentDeckLive,
    readAgentDeckQuestions,
} from "../integrations/agent-deck/agent-deck-plugin";
import { readAgentDeckMemories } from "../integrations/agent-deck/read-agent-deck-memories";
import {
    formatSpiralReviewSummary,
    readSpiralPeriodReview,
    readSpiralReview,
    readSpiralSnapshot,
    spiralPlugin,
} from "../integrations/nautilus-spiral";
import { notifyPlugin } from "../integrations/nautilus-notify";
import { readDecisionDays } from "../journal/read-decision-days";
import { journalDecisions } from "../recall/journal-decisions";
import { tr } from "../localization/select-interface-language";
import { isStandaloneProjectGroup } from "./build-brief-response";
import type { CommandContext } from "./command-availability";

function fmtMinutes(min: number | undefined): string {
    if (typeof min !== "number" || !Number.isFinite(min) || min <= 0) return "0m";
    const h = Math.floor(min / 60);
    const m = Math.round(min % 60);
    if (h > 0 && m > 0) return `${h}h${m}m`;
    if (h > 0) return `${h}h`;
    return `${m}m`;
}

function fmtTokens(tokens: number | undefined): string {
    if (typeof tokens !== "number" || !Number.isFinite(tokens) || tokens <= 0) return "";
    if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M tok`;
    if (tokens >= 1_000) return `${Math.round(tokens / 1_000)}K tok`;
    return `${Math.round(tokens)} tok`;
}

export async function buildReviewResponse(
    plugin: CommandContext,
    projectArg: string,
    isPrivate: boolean,
): Promise<OutboundMessage> {
    const app = plugin.app;
    const project = projectArg.replace(/^@/, "").trim();
    const blocks: RichBlock[] = [
        heading(
            project
                ? tr(`本周复盘 · ${project}`, `Weekly review · ${project}`)
                : tr("本周复盘与回顾", "Weekly review & trends"),
            "📊",
        ),
    ];

    const naut = spiralPlugin(app);
    if (naut) {
        const [snap, period] = await Promise.all([
            readSpiralSnapshot(app),
            readSpiralPeriodReview(app, "week", 0),
        ]);
        const review = readSpiralReview(app);
        const lines: string[] = [];
        if (period) {
            const label = period.label?.replace(/\s*\([^)]+\)\s*$/, "").trim();
            if (typeof period.activeDays === "number" && typeof period.daysCount === "number") {
                lines.push(
                    label
                        ? tr(
                              `${label} · 活跃 ${period.activeDays}/${period.daysCount} 天`,
                              `${label} · Active ${period.activeDays}/${period.daysCount}d`,
                          )
                        : tr(
                              `活跃 ${period.activeDays}/${period.daysCount} 天`,
                              `Active ${period.activeDays}/${period.daysCount}d`,
                          ),
                );
            }
            const f = period.fulfillment;
            if (f) {
                const totalDone = (f.plannedDone ?? 0) + (f.unplannedDone ?? 0);
                const bits: string[] = [];
                if (totalDone > 0) bits.push(tr(`完成 ${totalDone} 项`, `${totalDone} done`));
                if ((f.plannedTotal ?? 0) > 0)
                    bits.push(
                        tr(
                            `计划内 ${f.plannedDone ?? 0}/${f.plannedTotal}`,
                            `planned ${f.plannedDone ?? 0}/${f.plannedTotal}`,
                        ),
                    );
                if ((f.mainTotal ?? 0) > 0)
                    bits.push(
                        tr(
                            `主线 ${f.mainDone ?? 0}/${f.mainTotal}`,
                            `main ${f.mainDone ?? 0}/${f.mainTotal}`,
                        ),
                    );
                if ((f.stalledCount ?? 0) > 0)
                    bits.push(tr(`搁置 ${f.stalledCount} 项`, `${f.stalledCount} stalled`));
                if (bits.length) lines.push(bits.join(" · "));
            }
            const tb = period.timeBudget;
            const ha = period.humanAi;
            const timeBits: string[] = [];
            if ((tb?.tasks ?? 0) > 0)
                timeBits.push(
                    tr(`手头 ${fmtMinutes(tb?.tasks)}`, `Tasks ${fmtMinutes(tb?.tasks)}`),
                );
            const aiWall = ha?.aiWallTotal ?? tb?.aiWall ?? 0;
            if (aiWall > 0)
                timeBits.push(tr(`协作 ${fmtMinutes(aiWall)}`, `AI wall ${fmtMinutes(aiWall)}`));
            const aiAgent = ha?.aiAgentTotal ?? tb?.aiAgent ?? 0;
            if (aiAgent > 0 && aiAgent !== aiWall)
                timeBits.push(tr(`Agent ${fmtMinutes(aiAgent)}`, `Agent ${fmtMinutes(aiAgent)}`));
            if (typeof ha?.leverageRatio === "number" && ha.leverageRatio > 0)
                timeBits.push(
                    tr(`杠杆 ${ha.leverageRatio.toFixed(1)}x`, `${ha.leverageRatio.toFixed(1)}x`),
                );
            const tok = fmtTokens(ha?.aiTokensTotal);
            if (tok) timeBits.push(tok);
            if (timeBits.length) lines.push(timeBits.join(" · "));
        } else if (snap?.main?.history?.length) {
            const recent = snap.main.history.slice(-7);
            const totalDone = recent.reduce((acc, d) => acc + d.done, 0);
            const totalPlanned = recent.reduce((acc, d) => acc + d.total, 0);
            lines.push(
                tr(
                    `近 ${recent.length} 天主线完成：${totalDone}/${totalPlanned}`,
                    `Main tasks over ${recent.length}d: ${totalDone}/${totalPlanned}`,
                ),
            );
        }
        const reviewSummary = formatSpiralReviewSummary(review);
        if (reviewSummary) lines.push(reviewSummary);
        if (lines.length)
            blocks.push(bulletList(lines, tr("🌀 本周日程趋势", "🌀 Weekly schedule trend")));
    }

    if (isPrivate && plugin.settings.contextBridge.agentDeck) {
        const deck = readAgentDeckLive(app, 24 * 7);
        const mem = await readAgentDeckMemories(app, {
            scope: plugin.settings.contextBridge.agentDeckScope,
            excluded: plugin.settings.privateTools.excluded,
            project,
            limit: 1,
        });
        const questions = readAgentDeckQuestions(app, {
            days: 7,
            limit: 5,
            excluded: plugin.settings.privateTools.excluded,
        }).filter((q) => !project || q.project?.toLowerCase().includes(project.toLowerCase()));
        const deckLines: string[] = [];
        if (deck?.usage) {
            const trend = deck.stats?.find((st) => /7\s*日|日均|7d|avg/i.test(st.label));
            const trendSuffix = trend ? `（${trend.label} ${trend.value}）` : "";
            deckLines.push(
                tr(
                    `今日节奏：${deck.usage}${trendSuffix}`,
                    `Today: ${deck.usage}${trend ? ` (${trend.label} ${trend.value})` : ""}`,
                ),
            );
        }
        if (deck?.projectGroups?.length) {
            const top = deck.projectGroups
                .filter(
                    (g) =>
                        g.name &&
                        !isStandaloneProjectGroup(g) &&
                        (!project || g.name.toLowerCase().includes(project.toLowerCase())),
                )
                .slice(0, 4)
                .map((g) => g.name!);
            if (top.length)
                deckLines.push(
                    tr(`活跃项目：${top.join("、")}`, `Active projects: ${top.join(", ")}`),
                );
        }
        if (questions.length) {
            deckLines.push(
                tr(
                    `近期提问与旁问：${questions.length} 条`,
                    `Recent questions / btw: ${questions.length}`,
                ),
            );
            for (const q of questions.slice(0, 2)) {
                deckLines.push(`· ${q.text!.slice(0, 60)}`);
            }
        }
        if (mem.proposedCount > 0) {
            deckLines.push(
                tr(
                    `有 ${mem.proposedCount} 条待审记忆提案，可在桌面端 Agent Deck 审阅。`,
                    `${mem.proposedCount} proposed memory item(s) waiting for review on desktop.`,
                ),
            );
        }
        if (deckLines.length)
            blocks.push(
                bulletList(deckLines, tr("🤖 Agent 投入与沉淀", "🤖 Agent effort & memory")),
            );
    }

    if (isPrivate && plugin.settings.privateTools.weekly && plugin.settings.privateTools.journal) {
        const days = await readDecisionDays(
            app,
            plugin.companion.journal.dayAt(),
            7,
            plugin.settings.privateTools.excluded,
            () => true,
        );
        const rows = days
            .flatMap((note) =>
                journalDecisions(note.text, note.path, note.date, plugin.settings.forward_tag),
            )
            .filter((r) => !project || r.project?.toLowerCase() === project.toLowerCase())
            .sort((a, b) => b.date.localeCompare(a.date))
            .slice(0, 3);
        const candLines = rows.length
            ? rows.map((r, i) => `[${i + 1}] ${r.date} · ${r.excerpt.slice(0, 100)}`)
            : [
                  tr(
                      "近 7 天暂无可验证的决策候选。",
                      "No verified decision candidates in the last 7 days.",
                  ),
              ];
        blocks.push(
            bulletList(candLines, tr("📝 回顾候选（近 7 天）", "📝 Review candidates (7d)")),
        );
    }

    if (blocks.length === 1) {
        blocks.push(
            paragraph(
                tr(
                    "目前没有开启可汇总的周数据。开启螺旋日程、Agent Deck 或私聊决策检索后再试 /review。",
                    "No weekly data sources are enabled yet. Enable Nautilus Spiral, Agent Deck, or journal search and retry /review.",
                ),
            ),
        );
    }

    const actions: ActionButton[][] = [];
    if (notifyPlugin(app)?.pushInsight) {
        actions.push([
            { label: tr("🧭 查看完整周洞察", "🧭 Full weekly insight"), actionId: "co|nav|week" },
        ]);
    }

    return richMessage(blocks, {
        actions,
        options: { protectContent: isPrivate, disableLinkPreview: true },
    });
}
