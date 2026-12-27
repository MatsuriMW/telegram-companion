import type { Context } from "grammy";
import { moment } from "obsidian";
import type { CommandContext } from "./command-menu";
import type { VaultWriter } from "../../capture/save-message";
import { ActionTicketStore } from "../../channels/action-tickets";
import { authorizedPrivate } from "../access/authorize-private-query";
import {
    conflicts,
    enabled,
    extractProjectMention,
    type PrivateCommand,
} from "../../commands/private-command";
import { commandSpec } from "../../commands/command-catalog";
import { tr } from "../../localization/select-interface-language";
import { clip, queryOf, showFindings, type Findings } from "../../recall/decision-search";
import { querySources } from "../../recall/query-sources";
import { readDecisionDays } from "../../journal/read-decision-days";
import { journalDecisions } from "../../recall/journal-decisions";
import { readVaultSource } from "../../platform/read-vault-source";
import { assessSharedLink, draft, parseAssessment } from "../../links/assess-shared-link";
import { readPublicSource } from "../../links/read-public-source";
import { citedSummary, summaryTarget, summaryPrompt } from "../../models/cited-summary";
import { agentDeckPlugin } from "../../integrations/agent-deck/agent-deck-plugin";
import { readAgentDeckMemories } from "../../integrations/agent-deck/read-agent-deck-memories";
import { spiralPlugin } from "../../integrations/nautilus-spiral";
import { buildWaitResponse } from "../../dispatch/build-wait-response";
import { buildBriefResponse, listActiveBriefProjects } from "../../dispatch/build-brief-response";

interface Request {
    command: PrivateCommand;
    argument: string;
    mention?: string;
}

type Action = "save" | "trial" | "project" | "ignore" | "preview" | "summarize" | "confirm";

interface Result {
    request: Request;
    findings: Findings;
    subject?: string;
    origin?: string;
    article?: { id: string; date: string; excerpt: string };
    prompt?: string;
    target?: string;
}

interface TicketPayload {
    result: Result;
    actions: Action[];
    scope: string;
}

const buttonLabel = (action: Action): string =>
    ({
        save: tr("预览收藏", "Preview bookmark"),
        confirm: tr("确认收藏", "Save bookmark"),
        trial: tr("试用草稿", "Trial draft"),
        project: tr("立项草稿", "Project draft"),
        ignore: tr("忽略", "Dismiss"),
        preview: tr("预览模型输入", "Preview model input"),
        summarize: tr("仅发送这一次", "Send once"),
    })[action];

const options = { protect_content: true, link_preview_options: { is_disabled: true } };
const stale = () => tr("操作已失效，请重新查询。", "Action expired. Run the query again.");

export function trimEvidenceText(text: string, maxUnits = 3900): string | null {
    const suffix =
        "\n" +
        tr(
            "（其余条目已省略，可加关键词缩小范围）",
            "(Remaining entries omitted. Add keywords to narrow the search.)",
        );
    const lines = text.split("\n");
    const kept: string[] = [];
    let utf16 = 0;
    let codePoints = 0;
    for (const line of lines) {
        const sep = kept.length > 0 ? 1 : 0;
        const nextUtf16 = utf16 + sep + line.length;
        const nextCp = codePoints + sep + Array.from(line).length;
        if (nextUtf16 > maxUnits || nextCp > maxUnits) break;
        kept.push(line);
        utf16 = nextUtf16;
        codePoints = nextCp;
    }
    if (!kept.length) return null;
    return kept.join("\n") + suffix;
}

function dedupeTitleAndText(title: string, text: string): string {
    const t = title.trim();
    const b = text.trim();
    if (!t) return b;
    if (!b || t.toLowerCase().includes(b.toLowerCase())) return t;
    if (b.toLowerCase().includes(t.toLowerCase())) return b;
    return `${t} · ${b}`;
}

export class PrivateQueries {
    private tickets = new ActionTicketStore<TicketPayload>({ ttlMs: 300000, maxSize: 12 });
    private briefProjects = new ActionTicketStore<string>({ ttlMs: 300000, maxSize: 12 });
    private revision = 0;
    private closed = false;

    constructor(
        private plugin: CommandContext,
        private writer: VaultWriter,
    ) {}

    invalidate() {
        this.revision++;
        this.tickets.invalidate();
        this.briefProjects.invalidate();
    }

    close() {
        this.closed = true;
        this.invalidate();
    }

    private sourceFlags() {
        return {
            agentDeckLive: !!agentDeckPlugin(this.plugin.app),
            spiralLive: !!spiralPlugin(this.plugin.app),
        };
    }

    private scope() {
        const { settings: s } = this.plugin;
        const c = s.companion;
        return JSON.stringify([
            this.revision,
            s.privateTools,
            s.contextBridge,
            s.allow_users,
            s.forward_tag,
            s.is_custom_file,
            s.custom_file_path,
            s.insert_after_heading,
            s.target_heading,
            s.reverse_order,
            s.daily_note_time_cutoff,
            c.enabled,
            c.backend,
            c.cliPath,
            c.cliModel,
            c.anthropicModel,
            c.openaiBase,
            c.openaiModel,
        ]);
    }

    private liveAgentDeckReader(active: () => boolean) {
        const { app, settings: s } = this.plugin;
        if (!s.contextBridge.agentDeck || !agentDeckPlugin(app)) return undefined;
        return async (query: { project: string; terms: string[] }) => {
            if (!active()) return [];
            const mem = await readAgentDeckMemories(app, {
                scope: s.contextBridge.agentDeckScope,
                excluded: s.privateTools.excluded,
                project: query.project,
                terms: query.terms,
                limit: 5,
            });
            return mem.hits.map((hit) => ({
                source: "agentDeck" as const,
                id: `${hit.path}#${hit.id}`,
                ref: hit.id,
                project: hit.project || undefined,
                date: hit.date || moment().format("YYYY-MM-DD"),
                excerpt: clip(dedupeTitleAndText(hit.title, hit.text)),
            }));
        };
    }

    private async search(request: Request, active: () => boolean): Promise<Findings> {
        const { settings: s, app, companion } = this.plugin;
        const { command, argument } = request;
        const cfg = { ...s.privateTools };
        let q = queryOf(argument);
        if (command === "assess") {
            const { project } = extractProjectMention(parseAssessment(argument).body);
            if (!project) return { hits: [], gaps: [] };
            q = { project: project.toLowerCase(), terms: [] };
        } else if (command === "brief") {
            const project = argument.replace(/^@/, "").trim();
            if (!project) return { hits: [], gaps: [] };
            q = { project: project.toLowerCase(), terms: [] };
        }
        return querySources(
            command,
            q,
            cfg,
            async () =>
                (
                    await readDecisionDays(app, companion.journal.dayAt(), 30, cfg.excluded, active)
                ).flatMap((note) =>
                    journalDecisions(note.text, note.path, note.date, s.forward_tag),
                ),
            async (_, path) => {
                if (!active() || !path.endsWith(".json")) throw Error("Unavailable");
                const file = app.vault.getFileByPath(path);
                if (!file || file.path !== path) throw Error("Not found");
                return readVaultSource(app, file, cfg.excluded, active);
            },
            this.liveAgentDeckReader(active),
        );
    }

    private async present(
        ctx: Context,
        text: string,
        result: Result,
        actions: Action[],
        valid: () => boolean,
        extraRows?: { text: string; callback_data: string }[][],
    ) {
        if (!valid()) return;
        let outgoing = text;
        if (outgoing.length > 4000) {
            const trimmed = trimEvidenceText(outgoing);
            if (!trimmed) {
                await ctx.reply(
                    tr("内容过长，请缩小检索范围。", "Too much evidence. Narrow the query."),
                    options,
                );
                return;
            }
            outgoing = trimmed;
        }
        const rows: { text: string; callback_data: string }[][] = [];
        if (actions.length) {
            const payload: TicketPayload = {
                result,
                actions,
                scope: this.scope(),
            };
            const id = this.tickets.issue(payload, {
                singleUse: true,
                valid,
                messageId: "",
            });
            const keys = actions.map((action) => ({
                text: buttonLabel(action),
                callback_data: "pv|" + action + "|" + id,
            }));
            for (let i = 0; i < keys.length; i += 2) rows.push(keys.slice(i, i + 2));
            if (extraRows?.length) rows.push(...extraRows);
            const msg = await ctx.reply(outgoing, {
                ...options,
                reply_markup: { inline_keyboard: rows },
            });
            if (!valid()) return;
            this.tickets.bindMessageId(id, String(msg.message_id));
            return;
        }
        if (extraRows?.length) {
            await ctx.reply(outgoing, {
                ...options,
                reply_markup: { inline_keyboard: extraRows },
            });
            return;
        }
        await ctx.reply(outgoing, options);
    }

    private async buildWaitText(
        findings: Findings,
        active: () => boolean,
    ): Promise<{
        text: string;
        extraRows: { text: string; callback_data: string }[][];
    }> {
        const built = await buildWaitResponse(
            this.plugin.app,
            {
                agentDeckEnabled: !!this.plugin.settings.contextBridge.agentDeck,
                hasPendingSnapshot: !!this.plugin.settings.privateTools.pending,
            },
            findings,
            active,
        );
        const extraRows: { text: string; callback_data: string }[][] = built.showStaleButton
            ? [[{ text: tr("🐢 查看拖延项", "🐢 Stale tasks"), callback_data: "co|nav|stale" }]]
            : [];
        return { text: built.text, extraRows };
    }

    private async presentBriefPicker(ctx: Context, valid: () => boolean): Promise<void> {
        const projects = listActiveBriefProjects(
            this.plugin.app,
            !!this.plugin.settings.contextBridge.agentDeck,
            6,
        );
        if (!projects.length) {
            const hasDeck = !!agentDeckPlugin(this.plugin.app);
            const fallback =
                hasDeck && !this.plugin.settings.contextBridge.agentDeck
                    ? tr(
                          "📂 发 /brief 项目名 查看项目简报（如 /brief Atlas）。在 Obsidian「设置 → 上下文来源」开启 Agent Deck 直连后，这里会自动列出活跃项目按钮。",
                          "📂 Send /brief <project> for a project brief (e.g. /brief Atlas). Enable Agent Deck in Settings → Context Sources to show active project buttons here.",
                      )
                    : tr(
                          "📂 当前没有活跃项目按钮，直接发 /brief 项目名 查询即可（如 /brief Atlas）。",
                          "📂 No active project buttons right now. Send /brief <project> directly (e.g. /brief Atlas).",
                      );
            await ctx.reply(fallback, options);
            return;
        }
        const guide = commandSpec("brief")?.emptyArgGuide?.() ?? "/brief project";
        const issuedIds: string[] = [];
        const buttons = projects.map((proj) => {
            const id = this.briefProjects.issue(proj, { singleUse: true, valid, messageId: "" });
            issuedIds.push(id);
            return { text: `📂 ${proj}`, callback_data: `pv|bp|${id}` };
        });
        const rows: { text: string; callback_data: string }[][] = [];
        for (let i = 0; i < buttons.length; i += 2) rows.push(buttons.slice(i, i + 2));
        const msg = await ctx.reply(guide, { ...options, reply_markup: { inline_keyboard: rows } });
        if (!valid()) return;
        for (const id of issuedIds) this.briefProjects.bindMessageId(id, String(msg.message_id));
    }

    private async buildBriefText(project: string, findings: Findings): Promise<string> {
        return buildBriefResponse(
            this.plugin.app,
            project,
            {
                agentDeckEnabled: !!this.plugin.settings.contextBridge.agentDeck,
                excluded: this.plugin.settings.privateTools.excluded,
            },
            findings,
        );
    }

    async run(ctx: Context, request: Request) {
        const { settings: s } = this.plugin;
        const { command, argument, mention } = request;
        if (
            this.closed ||
            !authorizedPrivate(ctx, s) ||
            (mention && mention !== ctx.me.username?.toLowerCase())
        )
            return;
        const flags = this.sourceFlags();
        if (!enabled(s, command, flags)) {
            await ctx.reply(
                conflicts(s, command)
                    ? tr(
                          "触发词已占用，请先在本机调整自定义命令。",
                          "Resolve the custom command conflict in settings first.",
                      )
                    : tr("此功能未启用或来源未配置。", "Feature off or source not configured."),
                options,
            );
            return;
        }
        const scope = this.scope();
        const active = () =>
            !this.closed &&
            scope === this.scope() &&
            authorizedPrivate(ctx, s) &&
            enabled(s, command, this.sourceFlags());

        if (command === "brief" && !argument.trim()) {
            await this.presentBriefPicker(ctx, active);
            return;
        }
        if (command === "recall" && (!argument.trim() || argument.length > 160)) {
            await ctx.reply(
                commandSpec("recall")?.emptyArgGuide?.() ?? "/recall [@project] query",
                options,
            );
            return;
        }

        const findings = await this.search(request, active);
        if (!active()) return;
        const result: Result = { request, findings };
        const actions: Action[] = [];
        let extraRows: { text: string; callback_data: string }[][] | undefined;
        let text = showFindings(findings);

        if (command === "wait") {
            const built = await this.buildWaitText(findings, active);
            if (!active()) return;
            text = built.text;
            extraRows = built.extraRows;
        } else if (command === "brief") {
            text = await this.buildBriefText(argument.replace(/^@/, "").trim(), findings);
        } else if (command === "assess") {
            const { url, body } = parseAssessment(argument);
            if (url.length > 300 || (!url && !body)) {
                await ctx.reply(
                    commandSpec("assess")?.emptyArgGuide?.() ??
                        tr(
                            "用法：/assess [@项目] 正文，可在前面附上原始链接。",
                            "Usage: /assess [@project] text, optionally preceded by its URL.",
                        ),
                    options,
                );
                return;
            }
            const fetched =
                !body && url && s.privateTools.publicReads
                    ? await readPublicSource(url)
                    : { parts: [], gaps: [] };
            if (!active()) return;
            if (!body && !fetched.parts.length) {
                await ctx.reply(
                    fetched.gaps[0] ??
                        tr(
                            "需要正文。请把原文贴到 /assess [@项目] 后面。",
                            "Text required. Paste it after /assess [@project].",
                        ),
                    options,
                );
                return;
            }
            result.origin = url;
            result.subject = clip(body || fetched.parts[0].text, 600);
            result.article = {
                id: url || "Telegram #" + ctx.msg?.message_id,
                date: tr("收到于 ", "Received ") + moment().format("YYYY-MM-DD"),
                excerpt: clip(result.subject),
            };
            text = assessSharedLink(result.subject, findings, fetched.gaps);
            if (url) text += "\n" + url;
            for (const part of fetched.parts.slice(1))
                text += "\n" + part.origin + " · " + clip(part.text, 200);
            actions.push("save", "trial", "project", "ignore");
        }

        if (
            s.is_custom_file &&
            s.privateTools.journal &&
            ["recall", "brief", "assess"].includes(command)
        )
            text +=
                "\n" +
                tr(
                    "日记检索不覆盖单独指定的收件笔记。",
                    "Journal search excludes a separate inbox note.",
                );
        if (
            (findings.hits.length || result.article) &&
            command !== "wait" &&
            summaryTarget(s.companion)
        )
            actions.push("preview");
        await this.present(ctx, text, result, actions, active, extraRows);
    }

    async callback(ctx: Context, data: string) {
        const [, key, id, extra] = data.split("|");
        const { settings: s } = this.plugin;
        if (extra !== undefined || !id || !authorizedPrivate(ctx, s)) {
            await ctx.answerCallbackQuery({ text: stale() });
            return;
        }
        if (key === "bp") {
            const project = this.briefProjects.take(
                id,
                ctx.msg?.message_id !== undefined ? String(ctx.msg.message_id) : undefined,
            );
            if (!project) {
                await ctx.answerCallbackQuery({ text: stale() });
                return;
            }
            await ctx.answerCallbackQuery();
            await this.run(ctx, { command: "brief", argument: project });
            return;
        }
        const action = key as Action;
        const ticket = this.tickets.take(
            id,
            ctx.msg?.message_id !== undefined ? String(ctx.msg.message_id) : undefined,
        );
        if (!ticket || !ticket.actions.includes(action)) {
            await ctx.answerCallbackQuery({ text: stale() });
            return;
        }
        await ctx.answerCallbackQuery();
        const { result, scope: ticketScope } = ticket;
        const valid = () =>
            !this.closed &&
            ticketScope === this.scope() &&
            authorizedPrivate(ctx, s) &&
            enabled(s, result.request.command, this.sourceFlags());
        if (!valid() || action === "ignore") return;
        if (action === "trial" || action === "project") {
            await ctx.reply(draft(action, result.subject!), options);
            return;
        }
        if (action === "save" || action === "confirm") {
            const body = [result.origin, result.subject].filter(Boolean).join("\n");
            let longest = 2;
            for (const run of body.match(/~+/g) ?? []) {
                if (run.length > longest) longest = run.length;
            }
            const fence = "~".repeat(longest + 1);
            const content = [fence + "text", body, fence].join("\n");
            if (action === "save")
                await this.present(ctx, content, result, ["confirm", "ignore"], valid);
            else {
                await this.writer.insertBookmark(content, {
                    ...ctx.msg,
                    from: ctx.from,
                    date: moment().unix(),
                } as Parameters<VaultWriter["insertBookmark"]>[1]);
                if (valid()) await ctx.reply(tr("已收藏。", "Bookmark saved."), options);
            }
            return;
        }
        const current = await this.search(result.request, valid);
        if (!valid()) return;
        if (JSON.stringify(current) !== JSON.stringify(result.findings)) {
            await ctx.reply(stale(), options);
            return;
        }
        const citations = result.article ? [...current.hits, result.article] : current.hits;
        const prompt = summaryPrompt(citations);
        const target = summaryTarget(s.companion);
        if (!target) return;
        if (action === "preview") {
            await this.present(
                ctx,
                tr("仅发送下方材料到 ", "Send only the following to ") + target + "\n\n" + prompt,
                { ...result, prompt, target },
                ["summarize", "ignore"],
                valid,
            );
        } else if (action === "summarize" && result.target === target && prompt === result.prompt) {
            let ph: { chat: { id: number }; message_id: number } | null = null;
            try {
                ph = await ctx.reply(tr("⏳ 正在概括……", "⏳ Summarizing…"), options);
            } catch {
                /* proceed even if placeholder fails */
            }
            const progress = this.plugin.companion.progress.start(
                () => {
                    if (!valid()) return;
                    ctx.replyWithChatAction("typing").catch(() => {});
                },
                () => {
                    if (ph) void ctx.api.deleteMessage(ph.chat.id, ph.message_id).catch(() => {});
                },
            );
            let answer: string;
            try {
                ctx.replyWithChatAction("typing").catch(() => {});
                answer = await citedSummary(s.companion, citations, prompt);
            } finally {
                progress.finish();
                if (ph) await ctx.api.deleteMessage(ph.chat.id, ph.message_id).catch(() => {});
            }
            if (!valid()) return;
            const latest = await this.search(result.request, valid);
            if (valid())
                await ctx.reply(
                    JSON.stringify(current) === JSON.stringify(latest) ? answer : stale(),
                    options,
                );
        }
    }
}
