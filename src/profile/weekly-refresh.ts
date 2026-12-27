import { tr } from "../localization/select-interface-language";
import type { CompanionSettings } from "../settings/companion-settings";
import type { CompanionRuntimeState } from "../settings/companion-runtime-state";
import { moment } from "obsidian";

export type RefreshFailure = "missing" | "model" | "temporary" | "format" | "conflict" | "storage";
export interface WeeklyRefresh {
    id: string;
    period: string;
    attempts: number;
    startedAt: number;
    appliedAt?: number;
    phase: "legacy" | "generating" | "writing" | "applied" | "failed";
    failure?: RefreshFailure;
    retryAt?: number;
    delivery?: "pending" | "sent" | "failed";
    recipient?: number;
    path?: string;
}

export function restoreRefresh(
    state: Pick<CompanionRuntimeState, "weeklyRefresh">,
    legacyWeeklySent?: string,
) {
    if (!state.weeklyRefresh && legacyWeeklySent)
        state.weeklyRefresh = {
            period: legacyWeeklySent,
            phase: "legacy",
            startedAt: 0,
            attempts: 1,
            id: "",
        };
    const s = state.weeklyRefresh;
    if (s?.phase === "generating") {
        s.phase = "failed";
        s.failure = "temporary";
        s.retryAt = s.startedAt + 600000;
    }
}

export function scheduledPeriod(at: string, now = moment()) {
    const m = /^([01]?\d|2[0-3])[:：]([0-5]\d)$/.exec(at.trim());
    if (!m || now.day() !== 0) return "";
    const elapsed = now.hours() * 60 + now.minutes() - (+m[1] * 60 + +m[2]);
    return elapsed >= 0 && elapsed < 90 ? now.format("YYYY-MM-DD") : "";
}

export function shouldRefresh(
    c: Pick<CompanionSettings, "weeklyUpdate" | "weeklyUpdateAt">,
    state: Pick<CompanionRuntimeState, "weeklyRefresh">,
) {
    const period = scheduledPeriod(c.weeklyUpdateAt);
    if (!period || !c.weeklyUpdate) return false;
    const last = state.weeklyRefresh;
    if (last?.phase === "writing") return false;
    if (!last || last.period !== period) return true;
    return (
        last.phase === "failed" &&
        last.failure === "temporary" &&
        last.attempts < 2 &&
        !!last.retryAt &&
        Date.now() >= last.retryAt
    );
}

export function refreshStatus(state: WeeklyRefresh | null, active = false): string {
    if (!state) return tr("还没有更新记录", "No refresh recorded");
    const time = state.startedAt
        ? moment(state.startedAt).format("YYYY-MM-DD HH:mm")
        : state.period;
    const message = () => {
        if (state.phase === "legacy")
            return tr("旧版已尝试，结果未知", "Previous attempt, outcome unknown");
        if (state.phase === "generating") return tr("正在整理", "Updating");
        if (state.phase === "writing")
            return active
                ? tr("正在写入", "Writing")
                : tr("写入结果待核对", "Check the note before updating again");
        if (state.phase === "failed") {
            switch (state.failure) {
                case "missing":
                    return tr("未找到档案", "Profile note missing");
                case "temporary":
                    return tr("模型暂不可用或运行中断", "Model unavailable or run interrupted");
                case "format":
                    return tr("模型格式不符，未写入", "Unexpected response, profile unchanged");
                case "model":
                    return tr("模型调用失败", "Model request failed");
                case "conflict":
                    return tr(
                        "近况或配置已变动，请核对",
                        "Profile or settings changed, check before retrying",
                    );
                default:
                    return tr("存储出错，请核对档案", "Storage failed, check the profile");
            }
        }
        if (state.delivery === "sent") return tr("已写入，已发送", "Saved and sent");
        if (state.delivery === "failed")
            return tr(
                "已写入，未送达。可在设置中补发",
                "Saved, delivery failed. Resend from settings",
            );
        return active
            ? tr("已写入，正在发送", "Saved, sending")
            : tr("已写入，投递结果待核对", "Saved, check delivery before resending");
    };
    return time + " · " + message();
}
