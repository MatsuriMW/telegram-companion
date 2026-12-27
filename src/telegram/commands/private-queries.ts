import type { Context } from "grammy";
import { available, type CommandContext } from "./command-menu";
import type { VaultWriter } from "../../capture/save-message";
import { authorizedPrivate } from "../access/authorize-private-query";
import { conflicts, enabled, type PrivateCommand } from "../../commands/private-command";
import { tr } from "../../localization/select-interface-language";
import { clip, queryOf, showFindings, type Findings } from "../../recall/decision-search";
import { querySources } from "../../recall/query-sources";
import { readDecisionDays } from "../../journal/read-decision-days";
import { journalDecisions } from "../../recall/journal-decisions";
import { readVaultSource } from "../../platform/read-vault-source";
import { assessSharedLink, draft, parseAssessment } from "../../links/assess-shared-link";
import { readPublicSource } from "../../links/read-public-source";
import { citedSummary, summaryTarget, summaryPrompt } from "../../models/cited-summary";

import { moment } from "obsidian";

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
interface Ticket {
    result: Result;
    valid: () => boolean;
    messageId: number;
    actions: Action[];
    expires: number;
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

export class PrivateQueries {
    private tickets = new Map<string, Ticket>();
    private revision = 0;
    private closed = false;
    constructor(
        private plugin: CommandContext,
        private writer: VaultWriter,
    ) {}
    invalidate() {
        this.revision++;
        this.tickets.clear();
    }
    close() {
        this.closed = true;
        this.invalidate();
    }
    private scope() {
        const { settings: s } = this.plugin;
        const c = s.companion;
        return JSON.stringify([
            this.revision,
            s.privateTools,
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
    private async search(request: Request, active: () => boolean): Promise<Findings> {
        const { settings: s, app, companion } = this.plugin;
        const { command, argument } = request;
        const cfg = { ...s.privateTools };
        let text = argument;
        if (command === "assess") {
            const project = /^@([^\s]+)\s+/.exec(parseAssessment(argument).body)?.[1];
            if (!project) return { hits: [], gaps: [] };
            text = project;
        }
        return querySources(
            command,
            queryOf(text),
            cfg,
            async () =>
                (
                    await readDecisionDays(
                        app,
                        companion.journal.dayAt(),
                        command === "reviewweek" ? 7 : 30,
                        cfg.excluded,
                        active,
                    )
                ).flatMap((note) =>
                    journalDecisions(note.text, note.path, note.date, s.forward_tag),
                ),
            async (_, path) => {
                if (!active() || !path.endsWith(".json")) throw Error("Unavailable");
                const file = app.vault.getFileByPath(path);
                if (!file || file.path !== path) throw Error("Not found");
                return readVaultSource(app, file, cfg.excluded, active);
            },
        );
    }
    private async present(
        ctx: Context,
        text: string,
        result: Result,
        actions: Action[],
        valid: () => boolean,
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
        if (!actions.length) {
            await ctx.reply(outgoing, options);
            return;
        }
        const id = crypto.randomUUID();
        const keys = actions.map((action) => ({
            text: buttonLabel(action),
            callback_data: "pv|" + action + "|" + id,
        }));
        const rows = [];
        for (let i = 0; i < keys.length; i += 2) rows.push(keys.slice(i, i + 2));
        const msg = await ctx.reply(outgoing, {
            ...options,
            reply_markup: { inline_keyboard: rows },
        });
        if (!valid()) return;
        for (const [key, value] of this.tickets)
            if (value.expires <= Date.now() || this.tickets.size >= 12) this.tickets.delete(key);
        this.tickets.set(id, {
            result,
            valid,
            messageId: msg.message_id,
            actions,
            expires: Date.now() + 300000,
        });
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
        if (!enabled(s, command)) {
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
        if ((command === "recall" || command === "reed") && (!argument || argument.length > 160)) {
            await ctx.reply("/" + command + tr(" 项目 [关键词]", " project [keywords]"), options);
            return;
        }
        const scope = this.scope();
        const active = () =>
            !this.closed &&
            scope === this.scope() &&
            authorizedPrivate(ctx, s) &&
            enabled(s, command);
        const findings = await this.search(request, active);
        if (!active()) return;
        const result: Result = { request, findings };
        const actions: Action[] = [];
        let text = showFindings(findings);
        if (command === "assess") {
            const { url, body } = parseAssessment(argument);
            if (url.length > 300 || (!url && !body)) {
                await ctx.reply(
                    tr(
                        "用法：/assess [@项目 ]正文，可在前面附上原始链接。",
                        "Usage: /assess [@project ]text, optionally preceded by its URL.",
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
                            "需要正文。请把原文贴到 /assess [@项目 ]后面。",
                            "Text required. Paste it after /assess [@project ].",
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
        } else if (command === "reviewweek") {
            text =
                tr("最近七个日记日 · 回顾候选", "Review candidates · last seven journal days") +
                "\n" +
                text;
            if (available(this.plugin).notify)
                text +=
                    "\n" +
                    tr("完整周洞察沿用 /week。", "Use /week for the existing weekly insight.");
        }
        if (
            s.is_custom_file &&
            s.privateTools.journal &&
            ["recall", "reviewweek", "assess"].includes(command)
        )
            text +=
                "\n" +
                tr(
                    "日记检索不覆盖单独指定的收件笔记。",
                    "Journal search excludes a separate inbox note.",
                );
        if (
            (findings.hits.length || result.article) &&
            command !== "pending" &&
            summaryTarget(s.companion)
        )
            actions.push("preview");
        await this.present(ctx, text, result, actions, active);
    }
    async callback(ctx: Context, data: string) {
        const [, key, id, extra] = data.split("|");
        const action = key as Action;
        const ticket = this.tickets.get(id);
        const { settings: s } = this.plugin;
        if (
            !ticket ||
            extra !== undefined ||
            !ticket.actions.includes(action) ||
            !authorizedPrivate(ctx, s) ||
            ctx.msg?.message_id !== ticket.messageId ||
            !ticket.valid() ||
            Date.now() >= ticket.expires
        ) {
            await ctx.answerCallbackQuery({ text: stale() });
            return;
        }
        this.tickets.delete(id);
        await ctx.answerCallbackQuery();
        const { result } = ticket;
        const valid = () =>
            ticket.valid() && authorizedPrivate(ctx, s) && Date.now() < ticket.expires;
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
