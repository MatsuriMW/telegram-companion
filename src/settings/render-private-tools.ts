import { Notice, Setting } from "obsidian";
import type TelegramCompanionPlugin from "../plugin/telegram-companion-plugin";
import { privateCommands, conflicts } from "../commands/private-command";
import { tr } from "../localization/select-interface-language";

export function renderPrivateTools(el: HTMLElement, plugin: TelegramCompanionPlugin) {
    const settings = plugin.settings;
    const tools = settings.privateTools;
    const identity = new Setting(el)
        .setClass("tg-companion-rule-editor")
        .setName(tr("绑定私聊用户 ID", "Bind private user ID"));
    const save = async () => {
        plugin.bot?.queries.invalidate();
        await plugin.saveSettings();
        plugin.syncMenuSoon();
    };
    let draft = tools.userId;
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
    };
    identity.addText((t) => {
        t.setValue(draft).onChange((value) => {
            draft = value.trim();
            explain();
        });
        t.inputEl.addEventListener("focus", () => explain());
        identity.addButton((b) =>
            b.setButtonText(tr("确认绑定", "Bind")).onClick(async () => {
                if (
                    !/^[1-9]\d*$/.test(draft) ||
                    !Number.isSafeInteger(Number(draft)) ||
                    !settings.allow_users.includes(draft)
                ) {
                    explain(true);
                    return;
                }
                tools.userId = draft;
                try {
                    await save();
                } catch {
                    tools.userId = "";
                    plugin.bot?.queries.invalidate();
                    new Notice(tr("保存失败，绑定未生效。", "Save failed. Binding not applied."));
                }
                explain();
            }),
        );
        identity.addButton((b) =>
            b.setButtonText(tr("解绑", "Unbind")).onClick(async () => {
                draft = tools.userId = "";
                t.setValue("");
                explain();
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
            "/recall 项目 关键词 · 只查最近 30 个日记日的顶层决策。",
            "/recall project keywords · Top-level decisions in the last 30 journal days.",
        ),
    );
    toggle(
        "weekly",
        tr("每周候选", "Weekly candidates"),
        tr(
            "/reviewweek · 需要开启决策检索，最多三条，不自动发送。",
            "/reviewweek · Requires decision search. Up to three entries, on demand.",
        ),
    );
    toggle(
        "assess",
        tr("评估贴文", "Assess pasted text"),
        tr(
            "/assess 正文 · 可附链接，收藏前再次确认。",
            "/assess text · Optionally include a URL. Confirm before saving.",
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
            }),
        );
    const feeds = {
        agentDeck: "Agent Deck · /recall",
        nowledge: "Nowledge Mem · /recall",
        reed: "Reed · /reed",
        pending: tr("待决策", "Pending decisions") + " · /pending",
    };
    for (const key of Object.keys(feeds) as (keyof typeof feeds)[]) {
        new Setting(el)
            .setName(feeds[key])
            .setDesc(
                tr(
                    "指定库内授权快照 v1 的 JSON 路径。留空关闭。",
                    "Path to an authorized v1 JSON snapshot in this vault. Clear to disable.",
                ),
            )
            .addText((t) =>
                t.setValue(tools[key]).onChange(async (value) => {
                    tools[key] = value.trim();
                    await save();
                }),
            );
    }
}
