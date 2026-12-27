import type { App } from "obsidian";
import {
    agentDeckPlugin,
    isAgentDeckWaitingState,
    readAgentDeckLive,
    type AgentDeckSnapshotGroup,
    type AgentDeckSnapshotSession,
} from "../integrations/agent-deck/agent-deck-plugin";
import { readSpiralSnapshot, spiralPlugin } from "../integrations/nautilus-spiral";
import { notifyPlugin } from "../integrations/nautilus-notify";
import { clip, showFindings, type Findings } from "../recall/decision-search";
import { tr } from "../localization/select-interface-language";

export interface WaitResponseText {
    text: string;
    showStaleButton: boolean;
}

function clipEllipsis(text: string, max = 64): string {
    const clean = text.replace(/\s+/g, " ").trim();
    const chars = Array.from(clean);
    if (chars.length <= max) return clean;
    return chars.slice(0, max).join("").trimEnd() + "…";
}

function isStandaloneGroup(group: AgentDeckSnapshotGroup): boolean {
    const id = (group.id ?? "").trim().toLowerCase();
    const name = (group.name ?? "").trim().toLowerCase();
    return (
        id === "__standalone__" ||
        name === "独立会话" ||
        name === "standalone" ||
        name === "未归类" ||
        name === "unassigned"
    );
}

function resolveSessionProjectLabel(
    sess: AgentDeckSnapshotSession,
    groups: readonly AgentDeckSnapshotGroup[],
): string {
    const sid = sess.sid ?? sess.id;
    const rawProject = (sess.project ?? "").trim();
    const owner = groups.find(
        (g) =>
            (sid && g.sessions?.some((gs) => (gs.sid ?? gs.id) === sid)) ||
            (rawProject && g.name && g.name.trim().toLowerCase() === rawProject.toLowerCase()),
    );
    if (owner) {
        if (isStandaloneGroup(owner)) return tr("独立会话", "Standalone");
        if (owner.name?.trim()) return owner.name.trim();
    }
    if (!rawProject || (rawProject.length === 1 && /^[A-Za-z]$/.test(rawProject))) {
        return tr("独立会话", "Standalone");
    }
    return rawProject;
}

export async function buildWaitResponse(
    app: App,
    opts: { agentDeckEnabled: boolean; hasPendingSnapshot: boolean },
    findings: Findings,
    active: () => boolean,
): Promise<WaitResponseText> {
    const sections: string[] = [tr("⏳ 等你处理与卡住的事", "⏳ Items waiting on you")];
    const hasAgentDeck = !!agentDeckPlugin(app);

    if (opts.agentDeckEnabled && hasAgentDeck) {
        const live = readAgentDeckLive(app, 24);
        const groups = live?.projectGroups ?? [];
        const waitingSessions = (live?.sessions ?? []).filter((sess) =>
            isAgentDeckWaitingState(sess.state),
        );
        if (waitingSessions.length) {
            const collapsed = new Map<
                string,
                { project: string; title: string; stateLabel: string; ago: string; count: number }
            >();
            for (const sess of waitingSessions) {
                const project = resolveSessionProjectLabel(sess, groups);
                const title = clipEllipsis(sess.title ?? sess.sid ?? "", 64);
                const key = `${project}\n${title}`;
                const prev = collapsed.get(key);
                if (prev) {
                    prev.count++;
                } else {
                    collapsed.set(key, {
                        project,
                        title,
                        stateLabel: sess.stateLabel ?? sess.state ?? "waiting",
                        ago: sess.ago ?? "",
                        count: 1,
                    });
                }
            }
            const lines = [...collapsed.values()].slice(0, 6).map((item) => {
                const mult = item.count > 1 ? ` ×${item.count}` : "";
                const ago = item.ago ? ` · ${item.ago}` : "";
                return `· [${item.project}] ${item.title}${mult} (${item.stateLabel}${ago})`;
            });
            sections.push(tr("🤖 Agent 会话", "🤖 Agent sessions") + "\n" + lines.join("\n"));
        }
    }

    if (spiralPlugin(app)) {
        const snap = await readSpiralSnapshot(app);
        if (!active()) return { text: "", showStaleButton: false };
        const overflow = snap?.overflow ?? [];
        const suspended = snap?.suspended ?? [];
        const spiralLines: string[] = [];
        for (const item of overflow.slice(0, 5)) spiralLines.push(`· ${clip(item.label, 80)}`);
        for (const item of suspended.slice(0, 4))
            spiralLines.push(`· ${tr("暂停：", "Paused: ")}${clip(item.label, 80)}`);
        if (spiralLines.length) {
            sections.push(
                tr("🌀 今日溢出 / 暂停", "🌀 Spiral overflow / paused") +
                    "\n" +
                    spiralLines.join("\n"),
            );
        }
    }

    if (opts.hasPendingSnapshot || findings.hits.length || findings.gaps.length) {
        sections.push(
            tr("📋 授权待决策快照", "📋 Authorized pending snapshot") +
                "\n" +
                showFindings(findings),
        );
    }

    if (sections.length === 1) {
        sections.push(
            !opts.agentDeckEnabled && hasAgentDeck
                ? tr(
                      "当前没有等你拍板或卡住的事项。\n💡 检测到已安装 Agent Deck，在 Obsidian「设置 → 上下文来源」开启直连后，这里会实时汇总等你确认的 Agent 会话。",
                      "Nothing is waiting on you right now.\n💡 Agent Deck is installed. Enable direct read-only link in Settings → Context Sources to see waiting agent sessions here.",
                  )
                : tr("当前没有等你拍板或卡住的事项。", "Nothing is waiting on you right now."),
        );
    }

    return {
        text: sections.join("\n\n"),
        showStaleButton: !!notifyPlugin(app)?.pushStale,
    };
}
