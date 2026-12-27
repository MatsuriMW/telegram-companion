import type { App } from "obsidian";
import {
    agentDeckPlugin,
    readAgentDeckLive,
    readAgentDeckQuestions,
} from "../integrations/agent-deck/agent-deck-plugin";
import { readAgentDeckHandoffs } from "../integrations/agent-deck/read-agent-deck-handoffs";
import { clip, showFindings, type Findings } from "../recall/decision-search";
import { tr } from "../localization/select-interface-language";

export function isStandaloneProjectGroup(group: { id?: string; name?: string }): boolean {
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

export function listActiveBriefProjects(app: App, agentDeckEnabled: boolean, limit = 6): string[] {
    if (!agentDeckEnabled || !agentDeckPlugin(app)) return [];
    const live = readAgentDeckLive(app, 24 * 7);
    const projects: string[] = [];
    for (const group of live?.projectGroups ?? []) {
        if (isStandaloneProjectGroup(group)) continue;
        if (group.name && !projects.includes(group.name)) projects.push(group.name);
        if (projects.length >= limit) break;
    }
    return projects;
}

export async function buildBriefResponse(
    app: App,
    project: string,
    opts: { agentDeckEnabled: boolean; excluded: string },
    findings: Findings,
): Promise<string> {
    const needle = project.toLowerCase();
    const sections: string[] = [`📂 ${tr("项目简报", "Project brief")} · ${project}`];

    if (opts.agentDeckEnabled && agentDeckPlugin(app)) {
        const live = readAgentDeckLive(app, 24 * 7);
        const active = (live?.sessions ?? []).filter((sess) =>
            (sess.project ?? "").toLowerCase().includes(needle),
        );
        if (active.length) {
            sections.push(
                tr("🤖 活跃会话", "🤖 Live sessions") +
                    "\n" +
                    active
                        .slice(0, 4)
                        .map(
                            (sess) =>
                                `· ${clip(sess.title ?? sess.sid ?? "", 80)} (${sess.stateLabel ?? sess.state ?? ""})`,
                        )
                        .join("\n"),
            );
        }

        const handoffs = await readAgentDeckHandoffs(app, {
            project,
            excluded: opts.excluded,
            limit: 1,
        });
        if (handoffs.length) {
            const h = handoffs[0];
            const hLines: string[] = [];
            if (h.constraints.length)
                hLines.push(tr("硬约束：", "Constraints: ") + h.constraints.slice(0, 2).join("；"));
            if (h.rejectedApproaches.length)
                hLines.push(
                    tr("已否定：", "Rejected: ") + h.rejectedApproaches.slice(0, 2).join("；"),
                );
            if (h.next.length)
                hLines.push(tr("下一步：", "Next: ") + h.next.slice(0, 2).join("；"));
            if (hLines.length)
                sections.push(tr("🧭 最新交接", "🧭 Latest handoff") + "\n" + hLines.join("\n"));
        }

        const questions = readAgentDeckQuestions(app, {
            days: 7,
            limit: 10,
            excluded: opts.excluded,
        })
            .filter((q) => (q.project ?? "").toLowerCase().includes(needle))
            .slice(0, 3);
        if (questions.length) {
            sections.push(
                tr("❓ 近期提问", "❓ Recent questions") +
                    "\n" +
                    questions.map((q) => `· ${clip(q.text ?? "", 100)}`).join("\n"),
            );
        }
    }

    if (!findings.hits.length && !findings.gaps.length && sections.length > 1) {
        sections.push(
            tr(
                "🔎 暂无归属该项目的已确认记忆或近 30 天日记决策。",
                "🔎 No confirmed memories or 30-day journal decisions linked to this project yet.",
            ),
        );
    } else {
        sections.push(
            tr("🔎 记忆与决策", "🔎 Memories & decisions") + "\n" + showFindings(findings),
        );
    }
    return sections.join("\n\n");
}
