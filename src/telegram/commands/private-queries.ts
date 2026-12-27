import type { Context } from "grammy";
import { type CommandContext } from "./command-menu";
import { authorizedPrivate } from "../access/authorize-private-query";
import { conflicts, enabled, type PrivateCommand } from "../../commands/private-command";
import { tr } from "../../localization/select-interface-language";
import { queryOf, showFindings, type Findings } from "../../recall/decision-search";
import { querySources } from "../../recall/query-sources";
import { readDecisionDays } from "../../journal/read-decision-days";
import { readVaultSource } from "../../platform/read-vault-source";
import { citedSummary, summaryTarget, summaryPrompt } from "../../models/cited-summary";

interface Request {
    command: PrivateCommand;
    argument: string;
    mention?: string;
}
type Action = "ignore" | "preview" | "summarize";
interface Result {
    request: Request;
    findings: Findings;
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

const buttons: Record<Action, string> = {
    ignore: tr("忽略", "Dismiss"),
    preview: tr("预览模型输入", "Preview model input"),
    summarize: tr("仅发送这一次", "Send once"),
};
const options = { protect_content: true, link_preview_options: { is_disabled: true } };
const stale = () => tr("操作已失效，请重新查询。", "Action expired. Run the query again.");

export class PrivateQueries {
    private tickets = new Map<string, Ticket>();
    private revision = 0;
    private closed = false;
    constructor(private plugin: CommandContext) {}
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
        const { argument } = request;
        const cfg = { ...s.privateTools };
        const text = argument;
        return querySources(
            queryOf(text),
            cfg,
            () =>
                readDecisionDays(
                    app,
                    companion.journal.dayAt(),
                    30,
                    cfg.excluded,
                    s.forward_tag,
                    active,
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
        if (text.length > 4000) {
            await ctx.reply(
                tr("内容过长，请缩小检索范围。", "Too much evidence. Narrow the query."),
                options,
            );
            return;
        }
        if (!actions.length) {
            await ctx.reply(text, options);
            return;
        }
        const id = crypto.randomUUID();
        const keys = actions.map((action) => ({
            text: buttons[action],
            callback_data: "pv|" + action + "|" + id,
        }));
        const rows = [];
        for (let i = 0; i < keys.length; i += 2) rows.push(keys.slice(i, i + 2));
        const msg = await ctx.reply(text, { ...options, reply_markup: { inline_keyboard: rows } });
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
        if (command === "recall" && (!argument || argument.length > 160)) {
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
        if (s.is_custom_file && s.privateTools.journal)
            text +=
                "\n" +
                tr(
                    "日记检索不覆盖单独指定的收件笔记。",
                    "Journal search excludes a separate inbox note.",
                );
        if (findings.hits.length && summaryTarget(s.companion)) actions.push("preview");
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
        const current = await this.search(result.request, valid);
        if (!valid()) return;
        if (JSON.stringify(current) !== JSON.stringify(result.findings)) {
            await ctx.reply(stale(), options);
            return;
        }
        const citations = current.hits;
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
            const answer = await citedSummary(s.companion, citations, prompt);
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
