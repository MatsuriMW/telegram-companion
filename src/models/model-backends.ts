import { callCli } from "./run-claude-cli";
import { requestModelApi } from "./request-model-api";
import type { CompanionSettings } from "../settings/companion-settings";
import { tr } from "../localization/select-interface-language";
import { Platform } from "obsidian";

// 模型后端：Claude Code 命令行 / Anthropic API / OpenAI 兼容接口（DeepSeek、OpenRouter、Ollama……）
// 每次调用只发一段提示词、拿回一段文字，不带工具、不存会话。

export function backendLabel(c: CompanionSettings, b: Backend = c.backend): string {
    if (b === "anthropic")
        return `${backendName("anthropic")} · ${c.anthropicModel || tr("未填模型", "no model set")}`;
    if (b === "openai")
        return `${backendName("openai")} · ${c.openaiModel || tr("未填模型", "no model set")}`;
    return `${backendName("cli")} · ${c.cliModel || tr("默认模型", "default model")}`;
}

/** 写在回复末尾的短名字。 */
export function backendShort(c: CompanionSettings, b: Backend): string {
    if (b === "openai") return c.openaiModel || backendName("openai");
    if (b === "anthropic") return c.anthropicModel || backendName("anthropic");
    return backendName("cli");
}

/** 这个后端的参数填好了没有。 */
export function backendReady(c: CompanionSettings, b: Backend): boolean {
    if (b === "anthropic") return !!(c.anthropicKey && c.anthropicModel);
    if (b === "openai") return !!(c.openaiBase && c.openaiModel);
    return Platform.isDesktopApp;
}

/** 现在能用的备用后端：选了、和主后端不是同一个、参数也填好了才算。 */
export function fallbackBackend(c: CompanionSettings): Backend | null {
    const b = c.fallback;
    return b && b !== c.backend && backendReady(c, b) ? b : null;
}

export function fallbackLabel(c: CompanionSettings): string | null {
    const b = fallbackBackend(c);
    return b ? backendLabel(c, b) : null;
}

export interface BackendChoice {
    id: string;
    label: string;
    on: boolean;
}

/** 现在能切过去的后端：参数填好了的才算。 */
export function backendChoices(c: CompanionSettings): BackendChoice[] {
    const out: BackendChoice[] = [];
    if (Platform.isDesktopApp) {
        for (const m of CLI_MODELS) {
            out.push({
                id: `cli:${m}`,
                label: tr(`命令行 · ${m || "默认"}`, `CLI · ${m || "default"}`),
                on: c.backend === "cli" && (c.cliModel || "") === m,
            });
        }
    }
    if (backendReady(c, "anthropic")) {
        out.push({
            id: "anthropic",
            label: `Anthropic · ${c.anthropicModel}`,
            on: c.backend === "anthropic",
        });
    }
    if (backendReady(c, "openai"))
        out.push({ id: "openai", label: c.openaiModel, on: c.backend === "openai" });
    return out;
}

/** id 形如 "cli:sonnet" / "anthropic" / "openai"；认不出返回 false。 */
export function setBackend(c: CompanionSettings, id: string): boolean {
    const [b, m = ""] = String(id).split(":");
    if (!backendChoices(c).some((choice) => choice.id === id)) return false;
    c.backend = b as Backend;
    if (b === "cli") c.cliModel = m;
    return true;
}

export type Backend = "cli" | "anthropic" | "openai";
export const BACKEND_IDS: readonly Backend[] = ["cli", "anthropic", "openai"];
export function backendName(b: Backend): string {
    if (b === "anthropic") return "Anthropic API";
    if (b === "openai") return tr("OpenAI 兼容接口", "OpenAI-compatible");
    return tr("Claude 命令行", "Claude CLI");
}

export const CLI_MODELS = ["", "sonnet", "opus", "haiku"];
export async function callModel(
    c: CompanionSettings,
    prompt: string,
    timeoutSec = 240,
    backend: Backend = c.backend,
): Promise<string> {
    if (backend === "anthropic" || backend === "openai")
        return requestModelApi(c, prompt, timeoutSec, backend);
    return callCli(c, prompt, timeoutSec);
}
