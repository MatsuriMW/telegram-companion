export type PollingState =
    | "idle"
    | "starting"
    | "polling"
    | "retrying"
    | "conflict"
    | "unauthorized"
    | "error";

export interface PollingStatus {
    state: PollingState;
    since: number;
    retryInSec?: number;
}

export type PollingErrorKind = "conflict" | "unauthorized" | "transient" | "fatal";

const NETWORK_ERROR_CODES = new Set([
    "ECONNRESET",
    "ETIMEDOUT",
    "ENOTFOUND",
    "EAI_AGAIN",
    "ECONNREFUSED",
    "EPIPE",
    "UND_ERR_CONNECT_TIMEOUT",
    "UND_ERR_SOCKET",
]);

function numericErrorCode(err: unknown): number | undefined {
    if (typeof err !== "object" || err === null) return undefined;
    const code = (err as { error_code?: unknown }).error_code;
    return typeof code === "number" ? code : undefined;
}

function stringProp(err: unknown, key: "name" | "code" | "message"): string {
    if (typeof err !== "object" || err === null) return "";
    const value = (err as Record<string, unknown>)[key];
    return typeof value === "string" ? value : "";
}

export function classifyPollingError(err: unknown): PollingErrorKind {
    const apiCode = numericErrorCode(err);
    if (apiCode === 409) return "conflict";
    if (apiCode === 401) return "unauthorized";
    if (apiCode === 429 || (apiCode !== undefined && apiCode >= 500 && apiCode < 600)) {
        return "transient";
    }
    if (apiCode !== undefined) return "fatal";

    const name = stringProp(err, "name");
    const code = stringProp(err, "code");
    const message = stringProp(err, "message");
    if (
        name === "HttpError" ||
        NETWORK_ERROR_CODES.has(code) ||
        /fetch failed|network|socket hang up|timed? out|timeout|econnreset|enotfound|econnrefused|eai_again/i.test(
            message,
        )
    ) {
        return "transient";
    }
    return "fatal";
}
