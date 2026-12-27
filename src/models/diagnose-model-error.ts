import { tr } from "../localization/select-interface-language";

/**
 * Maps raw model/CLI errors to actionable bilingual diagnostics for the desktop
 * settings test notice. Never send this output to Telegram.
 */
export function diagnoseModelError(err: unknown): string {
    const raw =
        err instanceof Error
            ? err.message
            : typeof err === "string"
              ? err
              : typeof err === "object" &&
                  err !== null &&
                  "message" in err &&
                  typeof err.message === "string"
                ? err.message
                : "";
    const msg = raw.replace(/\s+/g, " ").trim();
    const code =
        typeof err === "object" && err !== null && "code" in err && typeof err.code === "string"
            ? err.code
            : "";

    if (
        code === "ENOENT" ||
        /\bENOENT\b|command not found|not recognized as an internal or external command/i.test(msg)
    ) {
        return tr(
            "找不到命令行程序，请检查可执行文件路径（CLI Path）或系统 PATH。",
            "CLI executable not found. Check the CLI path or system PATH.",
        );
    }
    if (/\b(401|403)\b|unauthorized|forbidden|invalid.?api.?key|authentication/i.test(msg)) {
        return tr(
            "鉴权失败（401/403），请检查 API Key 是否有效或命令行登录是否过期。",
            "Authentication failed (401/403). Check your API key or CLI login status.",
        );
    }
    if (/\b404\b|not found/i.test(msg)) {
        return tr(
            "接口地址或模型名不存在（404），请核对 Base URL 与模型名。",
            "Endpoint or model not found (404). Check the base URL and model name.",
        );
    }
    if (/\b429\b|rate.?limit|quota|too many requests|insufficient/i.test(msg)) {
        return tr(
            "触发限流或额度不足（429），请稍后重试或检查账单/配额。",
            "Rate limited or out of quota (429). Retry later or check your quota.",
        );
    }
    if (/timed? out|timeout|超时/i.test(msg)) {
        return tr(
            "请求超时，请检查网络连接、代理或后端响应速度。",
            "Request timed out. Check your network, proxy, or backend speed.",
        );
    }
    if (
        /ECONNREFUSED|ENOTFOUND|ECONNRESET|ETIMEDOUT|EAI_AGAIN|fetch failed|network|socket hang up/i.test(
            msg,
        )
    ) {
        return tr(
            "无法连接模型服务，请检查网络、代理或服务是否已启动。",
            "Cannot reach the model service. Check your network, proxy, or local server.",
        );
    }
    if (/returned nothing|没有返回内容/i.test(msg)) {
        return tr(
            "模型返回了空内容，请检查模型名和接口兼容性。",
            "The model returned an empty reply. Check the model name and API compatibility.",
        );
    }
    if (!msg) {
        return tr(
            "未知错误，请打开开发者控制台查看详情。",
            "Unknown error. Open the developer console for details.",
        );
    }
    return msg.length > 160 ? msg.slice(0, 160) + "…" : msg;
}
