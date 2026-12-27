import type { CompanionControls } from "../companion-controls";
import { type Backend, CLI_MODELS } from "../../models/model-backends";
import { tr } from "../../localization/select-interface-language";
import { Setting } from "obsidian";

const openAiPresets = (): [string, string][] => [
    ["https://api.deepseek.com", "DeepSeek"],
    ["https://api.openai.com/v1", "OpenAI"],
    ["https://openrouter.ai/api/v1", "OpenRouter"],
    ["http://localhost:11434/v1", tr("Ollama（本机）", "Ollama (local)")],
];

export function renderBackendFields(
    { containerEl, redraw, cc, save, text }: CompanionControls,
    b: Backend,
) {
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
                    .setPlaceholder(
                        tr(
                            "接口地址，例如 https://example.org/v1",
                            "Base URL, e.g. https://example.org/v1",
                        ),
                    )
                    .setValue(cc.openaiBase)
                    .onChange(async (v) => {
                        cc.openaiBase = v.trim();
                        await save();
                    }),
            )
            .addDropdown((d) => {
                d.addOption("", tr("常用服务…", "Common services…"));
                for (const [url, name] of openAiPresets()) d.addOption(url, name);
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
}
