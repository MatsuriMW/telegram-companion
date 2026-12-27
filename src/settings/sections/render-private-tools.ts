import { Notice, Setting } from "obsidian";
import type TelegramCompanionPlugin from "../../plugin/telegram-companion-plugin";
import { privateCommands, conflicts } from "../../commands/private-command";
import { inspectSnapshotHealth, type SnapshotHealth } from "../snapshot-health";
import { tr } from "../../localization/select-interface-language";

function formatSnapshotHealth(health: SnapshotHealth): string {
    switch (health.state) {
        case "empty":
            return "";
        case "missing":
            return tr(" · ⚠️ 未找到文件", " · ⚠️ File not found");
        case "expired":
            return tr(" · ⚠️ 快照已过期", " · ⚠️ Snapshot expired");
        case "invalid":
            return tr(" · ⚠️ 字段无效或不可用", " · ⚠️ Invalid or unavailable");
        case "ok": {
            const count = health.count ?? 0;
            const mins = health.minutesLeft ?? 1;
            return tr(
                ` · ✅ 正常：${count} 条 · 剩 ${mins} 分钟`,
                ` · ✅ OK: ${count} item(s) · ${mins}m left`,
            );
        }
    }
}

function uniqueAllowlistId(allowUsers: string[]): string | null {
    if (allowUsers.length !== 1) return null;
    const id = allowUsers[0];
    return /^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id)) ? id : null;
}

export function renderPrivateTools(el: HTMLElement, plugin: TelegramCompanionPlugin) {
    const settings = plugin.settings;
    const tools = settings.privateTools;
    const refreshFeeds: (() => void)[] = [];
    const runHealthChecks = () => {
        for (const fn of refreshFeeds) fn();
    };
    const identity = new Setting(el)
        .setClass("tg-companion-rule-editor")
        .setName(tr("绑定私聊用户 ID", "Bind private user ID"));
    const save = () => plugin.applySettings(undefined, { syncMenu: true });
    let draft = tools.userId;
    let quickButton: HTMLElement | null = null;
    const explain = (invalid = false) => {
        const collisions = privateCommands
            .filter((name) => conflicts(settings, name))
            .map((name) => "/" + name);
        const message = invalid
            ? tr(
                  "请先把完整的数字 ID 加入白名单。",
                  "Add the complete numeric ID to the allowlist first.",
              )
            : tools.userId
              ? tr("已绑定 ", "Bound to ") + tools.userId
              : tr(
                    "尚未绑定。只允许一个白名单数字 ID，与主动投递对象无关。",
                    "Unbound. Bind one numeric ID on the allowlist, independent of outbound notifications.",
                );
        identity.setDesc(
            message +
                (collisions.length
                    ? tr(" 请先解决同名命令冲突 ", " Resolve command conflicts first ") +
                      collisions.join(" ")
                    : ""),
        );
        if (quickButton) quickButton.style.display = tools.userId ? "none" : "";
    };
    const bindId = async (id: string, input: { setValue: (v: string) => unknown }) => {
        if (
            !/^[1-9]\d*$/.test(id) ||
            !Number.isSafeInteger(Number(id)) ||
            !settings.allow_users.includes(id)
        ) {
            explain(true);
            return;
        }
        draft = id;
        input.setValue(id);
        tools.userId = id;
        try {
            await save();
        } catch {
            tools.userId = "";
            plugin.bot?.queries.invalidate();
            new Notice(tr("保存失败，绑定未生效。", "Save failed. Binding not applied."));
        }
        explain();
        runHealthChecks();
    };
    identity.addText((t) => {
        t.setValue(draft).onChange((value) => {
            draft = value.trim();
            explain();
        });
        t.inputEl.addEventListener("focus", () => explain());
        // Keep Bind at button index 0 and Unbind at index 1 for desktop smoke test compatibility.
        identity.addButton((b) =>
            b.setButtonText(tr("确认绑定", "Bind")).onClick(() => bindId(draft, t)),
        );
        identity.addButton((b) =>
            b.setButtonText(tr("解绑", "Unbind")).onClick(async () => {
                draft = tools.userId = "";
                t.setValue("");
                explain();
                runHealthChecks();
                try {
                    await save();
                } catch {
                    new Notice(
                        tr(
                            "当前已停用，请在重启前重试保存。",
                            "Disabled for now. Retry saving before restarting.",
                        ),
                    );
                }
            }),
        );
        const singleId = uniqueAllowlistId(settings.allow_users);
        if (singleId && !tools.userId) {
            identity.addButton((b) => {
                quickButton = b.buttonEl;
                b.setButtonText(tr(`绑定 ${singleId}`, `Bind ${singleId}`)).onClick(() =>
                    bindId(singleId, t),
                );
            });
        }
    });
    explain();
    const toggle = (
        key: "journal" | "weekly" | "assess" | "publicReads",
        title: string,
        desc: string,
    ) =>
        new Setting(el)
            .setName(title)
            .setDesc(desc)
            .addToggle((t) =>
                t.setValue(tools[key]).onChange(async (value) => {
                    tools[key] = value;
                    await save();
                }),
            );
    toggle(
        "journal",
        tr("决策检索", "Decision search"),
        tr(
            "/recall [@项目] 关键词 与 /brief [项目] · 查最近 30 个日记日的顶层决策。",
            "/recall [@project] query and /brief [project] · Top-level decisions in the last 30 journal days.",
        ),
    );
    toggle(
        "weekly",
        tr("每周回顾候选", "Weekly review candidates"),
        tr(
            "/review · 需要开启决策检索，在私聊段落附最多三条带出处回顾候选。",
            "/review · Requires decision search. Includes up to three cited candidates in private chat.",
        ),
    );
    toggle(
        "assess",
        tr("评估贴文", "Assess pasted text"),
        tr(
            "/assess [URL] [@项目] 正文 · 对照项目记忆与日记决策，收藏前再次确认。",
            "/assess [URL] [@project] text · Cross-checks project context. Confirm before saving.",
        ),
    );
    toggle(
        "publicReads",
        tr("按需读取公开链接", "Read public links on demand"),
        tr(
            "仅当 /assess 只给链接时请求 X 公开嵌入或 GitHub README。",
            "Only for URL-only /assess requests. Fetch public X embeds or GitHub READMEs.",
        ),
    );
    new Setting(el)
        .setName(tr("排除路径", "Excluded paths"))
        .setDesc(tr("库内文件或目录，逗号分隔。", "Vault files or folders, separated by commas."))
        .addText((t) =>
            t.setValue(tools.excluded).onChange(async (v) => {
                tools.excluded = v;
                await save();
                runHealthChecks();
            }),
        );
    const feeds = {
        agentDeck: "Agent Deck · /recall /brief",
        nowledge: "Nowledge Mem · /recall",
        reed: "Reed · /recall",
        pending: tr("待决策", "Pending decisions") + " · /wait",
    };
    const baseDesc = () =>
        tr(
            "指定库内授权快照 v1 的 JSON 路径。留空关闭。",
            "Path to an authorized v1 JSON snapshot in this vault. Clear to disable.",
        );
    for (const key of Object.keys(feeds) as (keyof typeof feeds)[]) {
        let seq = 0;
        const row = new Setting(el).setName(feeds[key]).setDesc(baseDesc());
        const checkHealth = () => {
            const ticket = ++seq;
            void inspectSnapshotHealth(
                plugin.app,
                tools[key],
                key,
                tools.userId,
                tools.excluded,
            ).then((health) => {
                if (ticket !== seq) return;
                row.setDesc(baseDesc() + formatSnapshotHealth(health));
            });
        };
        refreshFeeds.push(checkHealth);
        row.addText((t) =>
            t.setValue(tools[key]).onChange(async (value) => {
                tools[key] = value.trim();
                await save();
                checkHealth();
            }),
        );
        checkHealth();
    }
}
