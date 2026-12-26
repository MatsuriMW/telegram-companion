import type { Backend } from "./model-backends";
import type { CompanionSettings } from "../settings/companion-settings";
import { tr } from "../localization/select-interface-language";
import { requestUrl } from "obsidian";

export async function requestModelApi(
    c: CompanionSettings,
    prompt: string,
    timeoutSec: number,
    backend: Exclude<Backend, "cli">,
): Promise<string> {
    if (backend === "anthropic") {
        if (!c.anthropicKey)
            throw new Error(tr("还没填 Anthropic API key", "No Anthropic API key yet"));
        return callHttp(
            "https://api.anthropic.com/v1/messages",
            { "x-api-key": c.anthropicKey, "anthropic-version": "2023-06-01" },
            {
                model: c.anthropicModel,
                max_tokens: 4096,
                messages: [{ role: "user", content: prompt }],
            },
            (d: AnthropicReply) =>
                (d.content || [])
                    .filter((x) => x.type === "text")
                    .map((x) => x.text ?? "")
                    .join(""),
            timeoutSec,
        );
    }
    if (!c.openaiBase || !c.openaiModel)
        throw new Error(tr("还没填接口地址或模型名", "No API address or model name yet"));
    return callHttp(
        c.openaiBase.replace(/\/+$/, "") + "/chat/completions",
        c.openaiKey ? { Authorization: `Bearer ${c.openaiKey}` } : {},
        { model: c.openaiModel, messages: [{ role: "user", content: prompt }] },
        (d: OpenAiReply) => d.choices?.[0]?.message?.content ?? "",
        timeoutSec,
    );
}
// The parts of each provider's reply that are read here.
interface ApiError {
    error?: { message?: string } | string;
}
interface AnthropicReply extends ApiError {
    content?: { type: string; text?: string }[];
}
interface OpenAiReply extends ApiError {
    choices?: { message?: { content?: string } }[];
}
async function callHttp<T extends ApiError>(
    url: string,
    headers: Record<string, string>,
    body: unknown,
    pick: (d: T) => string,
    timeoutSec: number,
): Promise<string> {
    const req = requestUrl({
        url,
        method: "POST",
        contentType: "application/json",
        headers,
        body: JSON.stringify(body),
        throw: false,
    });
    const res = await Promise.race([
        req,
        new Promise<never>((_, rej) =>
            window.setTimeout(
                () => rej(new Error(tr("模型超时", "The model timed out"))),
                timeoutSec * 1000,
            ),
        ),
    ]);
    let d: T | null = null;
    try {
        d = res.json as T;
    } catch {
        /* 不是 JSON */
    }
    if (res.status >= 400) {
        const e = d?.error;
        const why = (typeof e === "string" ? e : e?.message) || res.text || "";
        throw new Error(
            tr(
                `模型接口 ${res.status}：${why.slice(0, 200)}`,
                `Model API ${res.status}: ${why.slice(0, 200)}`,
            ),
        );
    }
    const text = String((d && pick(d)) || "").trim();
    if (!text) throw new Error(tr("模型没有返回内容", "The model returned nothing"));
    return text;
}
