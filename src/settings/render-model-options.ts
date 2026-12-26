import type { CompanionControls } from "./companion-controls";
import {
    backendLabel,
    backendReady,
    fallbackBackend,
    BACKEND_NAMES,
    CLI_MODELS,
    type Backend,
} from "../models/model-backends";
import { tr } from "../localization/select-interface-language";
import { type ButtonComponent, Setting, Notice } from "obsidian";

const OPENAI_PRESETS: [string, string][] = [
    ["https://api.deepseek.com", "DeepSeek"],
    ["https://api.openai.com/v1", "OpenAI"],
    ["https://openrouter.ai/api/v1", "OpenRouter"],
    ["http://localhost:11434/v1", tr("Ollama（本机）", "Ollama (local)")],
];

export function renderModelOptions({
    containerEl,
    plugin,
    redraw,
    co,
    cc,
    save,
    text,
}: CompanionControls) {
    // ---- 背后的模型
    new Setting(containerEl).setName(tr("背后的模型", "Model")).setHeading();
    new Setting(containerEl)
        .setName(tr("用哪个后端", "Backend"))
        .setDesc(
            tr(
                "陪聊、小结、更新档案都走这里。日记摘要和陪伴档案会发给你选的这家服务。也可以在 Telegram 里发「模型」切换",
                "Used for chat, summaries and profile updates. Your daily-note summary and profile are sent to the service you pick. You can also switch with /model in Telegram",
            ),
        )
        .addDropdown((d) => {
            for (const k of Object.keys(BACKEND_NAMES) as Backend[])
                d.addOption(k, BACKEND_NAMES[k]);
            d.setValue(cc.backend).onChange(async (v) => {
                cc.backend = v as Backend;
                await save();
                redraw();
            });
        });
    // 每种后端自己的参数：主后端和备用后端都在各自下面填
    const fields = (b: Backend) => {
        if (b === "cli") {
            text(
                tr("　claude 命令行路径", "　Path to the claude CLI"),
                tr(
                    "要先装好并登录 Claude Code；用的是命令行自己的登录，不用填 key",
                    "Install Claude Code and log in first; it uses the CLI's own login, so no key is needed",
                ),
                "cliPath",
                "~/.local/bin/claude",
            );
            const known = CLI_MODELS.includes(cc.cliModel);
            new Setting(containerEl)
                .setName(tr("　模型", "　Model"))
                .setDesc(
                    tr(
                        "可以选别名，也可以在右边填完整的模型名；空着用命令行的默认模型",
                        "Pick an alias or type a full model name on the right; empty uses the CLI's default",
                    ),
                )
                .addDropdown((d) => {
                    for (const m of CLI_MODELS) d.addOption(m, m || tr("默认", "default"));
                    if (!known) d.addOption(cc.cliModel, cc.cliModel);
                    d.setValue(cc.cliModel).onChange(async (v) => {
                        cc.cliModel = v;
                        await save();
                        redraw();
                    });
                })
                .addText((t) =>
                    t
                        .setPlaceholder(tr("完整模型名", "Full model name"))
                        .setValue(known ? "" : cc.cliModel)
                        .onChange(async (v) => {
                            cc.cliModel = v.trim();
                            await save();
                        }),
                );
        } else if (b === "anthropic") {
            text(
                "　API key",
                tr(
                    "存在本插件的 data.json 里；库要是同步到别处，记得别把这个文件公开",
                    "Stored in this plugin's data.json; if your vault syncs somewhere, keep that file private",
                ),
                "anthropicKey",
                "sk-ant-…",
                true,
            );
            text(tr("　模型", "　Model"), "", "anthropicModel", "claude-sonnet-5-5");
        } else {
            new Setting(containerEl)
                .setName(tr("　接口地址", "　API address"))
                .setDesc(
                    tr(
                        "到 /v1 为止（不带 /chat/completions）；右边可以选常用的",
                        "Up to /v1 (without /chat/completions); common ones are on the right",
                    ),
                )
                .addText((t) =>
                    t
                        .setPlaceholder("https://…/v1")
                        .setValue(cc.openaiBase)
                        .onChange(async (v) => {
                            cc.openaiBase = v.trim();
                            await save();
                        }),
                )
                .addDropdown((d) => {
                    d.addOption("", tr("常用服务…", "Common services…"));
                    for (const [url, name] of OPENAI_PRESETS) d.addOption(url, name);
                    d.onChange(async (v) => {
                        if (!v) return;
                        cc.openaiBase = v;
                        await save();
                        redraw();
                    });
                });
            text(
                "　API key",
                tr(
                    "本机的 Ollama 可以空着。存在本插件的 data.json 里",
                    "Can be empty for a local Ollama. Stored in this plugin's data.json",
                ),
                "openaiKey",
                "sk-…",
                true,
            );
            text(
                tr("　模型", "　Model"),
                tr("照那家服务的文档填模型名", "The model name from that service's docs"),
                "openaiModel",
            );
        }
    };
    fields(cc.backend);
    // 备用后端：主后端报错时自动换过去重试一次
    const others = (Object.keys(BACKEND_NAMES) as Backend[]).filter((k) => k !== cc.backend);
    const picked = cc.fallback && cc.fallback !== cc.backend ? cc.fallback : "";
    new Setting(containerEl)
        .setName(tr("备用后端", "Fallback backend"))
        .setDesc(
            (picked && !backendReady(cc, picked)
                ? tr(
                      "⚠️ 选的这个备用后端参数还没填全，现在不会生效。",
                      "⚠️ The fallback backend is not fully set up, so it is not used yet. ",
                  )
                : "") +
                tr(
                    "上面的后端报错时（额度用完、超时、登录失效），自动用备用的重试一次，回复末尾会注明这次是谁回的；之后 10 分钟直接走备用。用到备用时，日记摘要和陪伴档案也会发给备用的那家服务。选好后在下面填它的参数，比如选 OpenAI 兼容接口、接口地址选 DeepSeek，再填 key 和模型名",
                    "When the backend above fails (quota, timeout, expired login), it retries once with the fallback and notes who answered; for the next 10 minutes it goes straight to the fallback. Your daily-note summary and profile are then sent to that service too. Fill in its settings below once picked, e.g. OpenAI-compatible with DeepSeek as the address, then a key and a model name",
                ),
        )
        .addDropdown((d) => {
            d.addOption("", tr("不用备用", "No fallback"));
            for (const k of others)
                d.addOption(
                    k,
                    BACKEND_NAMES[k] +
                        (backendReady(cc, k) ? "" : tr("（参数没填全）", " (not set up)")),
                );
            d.setValue(picked).onChange(async (v) => {
                cc.fallback = v as Backend | "";
                await save();
                redraw();
            });
        });
    if (picked) fields(picked);
    const fb = fallbackBackend(cc);
    const tryOn = (b: ButtonComponent, backend: Backend, label: string) =>
        b.setButtonText(label).onClick(async () => {
            b.setDisabled(true).setButtonText(tr("在等回复…", "Waiting for a reply…"));
            try {
                const out = await co.llmOn(
                    backend,
                    tr("只回答两个字：收到", "Reply with just the word: received"),
                    60,
                );
                new Notice(
                    tr(
                        `${BACKEND_NAMES[backend]}回了：${out.slice(0, 60)}`,
                        `${BACKEND_NAMES[backend]} answered: ${out.slice(0, 60)}`,
                    ),
                );
                if (!plugin.settings.model_tested) {
                    plugin.settings.model_tested = true;
                    await plugin.saveSettings();
                }
            } catch (e) {
                new Notice(
                    tr(`${BACKEND_NAMES[backend]}没连上：`, `${BACKEND_NAMES[backend]} failed: `) +
                        String((e as Error).message || e).slice(0, 200),
                    8000,
                );
            }
            b.setDisabled(false).setButtonText(label);
        });
    const test = new Setting(containerEl)
        .setName(tr("试一下", "Test"))
        .setDesc(
            tr(
                `现在：${backendLabel(co.cfg)}${fb ? `；备用：${backendLabel(cc, fb)}` : ""}`,
                `Now: ${backendLabel(co.cfg)}${fb ? `; fallback: ${backendLabel(cc, fb)}` : ""}`,
            ),
        )
        .addButton((b) => tryOn(b, cc.backend, tr("发一句测试", "Send a test")));
    // 刚在上面填完备用的参数还没重画，按钮也要在；没填全时点了会说缺什么
    if (picked) test.addButton((b) => tryOn(b, picked, tr("测备用", "Test fallback")));
}
