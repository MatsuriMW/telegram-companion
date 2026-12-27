import { installed } from "./installed-plugin";
import { tr } from "../localization/select-interface-language";
import type { moment, App } from "obsidian";
type Moment = ReturnType<typeof moment>;

export interface SpiralItem {
    kind: string;
    state: string;
    label: string;
    line: number;
    doing?: boolean;
    container?: boolean;
    stamp?: number | null;
}

export interface SpiralBreak {
    word: string;
    since: number;
    labels: string[];
    focus?: boolean;
}

export interface SpiralSettings {
    dayCutoff?: number | null;
    breakState?: SpiralBreak | null;
}

export interface SpiralCore {
    parseJournal(text: string, settings: SpiralSettings): SpiralItem[];
    workKey(text: string): string;
    stripProgress(text: string): string;
    stripDuration(text: string): string;
    parseDuration(text: string): number | null;
}

export interface SpiralMainSummary {
    done: number;
    total: number;
    tasks?: Array<{ label: string; state: string; goal?: string }>;
    next?: { label: string; state: string; goal?: string } | null;
    history?: Array<{ date: string; done: number; total: number }>;
}

export interface SpiralCapacitySnapshot {
    available?: number;
    demand?: number;
    left?: number;
    tone?: string;
    status?: { key?: string; label?: string; value?: number };
}

export interface SpiralSnapshot {
    schemaVersion?: number;
    today?: string;
    bounds?: { start: number; end: number };
    main?: SpiralMainSummary | null;
    doing?: Array<{ label: string; main?: boolean; start?: number | null }> | null;
    todo?: { total: number; rows: Array<{ label: string; note: string }> };
    capacity?: SpiralCapacitySnapshot | null;
    overflow?: Array<{ label: string }>;
    suspended?: Array<{ label: string }>;
}

export interface SpiralPomodoroSummary {
    label: string;
    minutes: number;
    remainingMin: number;
    start: number;
    end: number;
    taskKey: string;
    isIndependent: boolean;
}

export interface SpiralApi {
    version: number;
    today?(): Moment;
    snapshot?(opts?: { includeLive?: boolean }): Promise<SpiralSnapshot>;
    getPomodoroSummary?(nowMs?: number): SpiralPomodoroSummary | null;
}

export interface SpiralReviewData {
    summary?: string;
    n?: number;
    days?: number;
    sumE?: number;
    sumA?: number;
    ratio?: number;
    median?: number;
    over?: number;
    under?: number;
}

export function formatSpiralReviewSummary(review: SpiralReviewData | null): string | null {
    if (!review) return null;
    if (typeof review.summary === "string" && review.summary.trim()) {
        return review.summary.trim();
    }
    if (
        typeof review.n === "number" &&
        review.n > 0 &&
        typeof review.ratio === "number" &&
        Number.isFinite(review.ratio)
    ) {
        const windowDays = typeof review.days === "number" && review.days > 0 ? review.days : 30;
        const pct = Math.round(review.ratio * 100);
        const over = typeof review.over === "number" ? review.over : 0;
        const under = typeof review.under === "number" ? review.under : 0;
        return tr(
            `近 ${windowDays} 天 ${review.n} 项估时复盘：实际/预估 ${pct}%（超时 ${over} · 提前 ${under}）`,
            `Estimate review (${windowDays}d, ${review.n} tasks): actual/est ${pct}% (over ${over} · under ${under})`,
        );
    }
    return null;
}

export interface SpiralPeriodReview {
    label?: string;
    daysCount?: number;
    activeDays?: number;
    fulfillment?: {
        plannedTotal?: number;
        plannedDone?: number;
        unplannedDone?: number;
        mainDone?: number;
        mainTotal?: number;
        stalledCount?: number;
    };
    timeBudget?: {
        tasks?: number;
        aiWall?: number;
        aiAgent?: number;
        recordedTotal?: number;
    };
    humanAi?: {
        aiWallTotal?: number;
        aiAgentTotal?: number;
        leverageRatio?: number;
        aiTokensTotal?: number;
    };
}

export interface SpiralPlugin {
    core: SpiralCore;
    settings: SpiralSettings;
    api?: SpiralApi;
    journalDayCutoff?(): number;
    journalPath(day: Moment): string;
    saveData(data: SpiralSettings): Promise<void>;
    capacityText?(): Promise<string>;
    telegramReport?(): Promise<string>;
    spiralPng?(offset?: number, px?: number): Promise<Uint8Array | ArrayBuffer | null>;
    reviewData?(): SpiralReviewData | null;
    computePeriodReview?(
        mode?: "day" | "week" | "month",
        offset?: number,
    ): Promise<SpiralPeriodReview | null>;
    tgSendWithSpiral?(
        token: string,
        chatId: number,
        text: string,
        opts?: { html?: boolean },
    ): Promise<boolean>;
    tgBreakStart?(word: string, at: number): Promise<{ already?: boolean; b: SpiralBreak }>;
    tgBreakEnd?(at: number): Promise<{
        word: string;
        mins: number;
        from: string;
        to: string;
        labels: string[];
        focus?: boolean;
    }>;
    markDay?(cmd: "sleep" | "wake", at: number): Promise<string>;
}

/** nautilus-spiral: parses the daily note into a schedule. */
export function spiralPlugin(app: App): SpiralPlugin | null {
    const p = installed<Partial<SpiralPlugin>>(app, "nautilus-spiral");
    return p && p.core ? (p as SpiralPlugin) : null;
}

export async function readSpiralSnapshot(app: App): Promise<SpiralSnapshot | null> {
    const p = spiralPlugin(app);
    if (!p?.api?.snapshot) return null;
    try {
        const snap = await p.api.snapshot({ includeLive: true });
        return snap && typeof snap === "object" ? snap : null;
    } catch {
        return null;
    }
}

export function readSpiralPomodoro(app: App): SpiralPomodoroSummary | null {
    const p = spiralPlugin(app);
    if (!p?.api?.getPomodoroSummary) return null;
    try {
        return p.api.getPomodoroSummary(Date.now()) ?? null;
    } catch {
        return null;
    }
}

export async function renderSpiralImage(
    app: App,
    offset = 0,
    px = 1080,
): Promise<Uint8Array | null> {
    const p = spiralPlugin(app);
    if (!p?.spiralPng) return null;
    try {
        const raw = await p.spiralPng(offset, px);
        if (!raw) return null;
        return raw instanceof Uint8Array ? raw : new Uint8Array(raw);
    } catch {
        return null;
    }
}

export function readSpiralReview(app: App): SpiralReviewData | null {
    const p = spiralPlugin(app);
    if (!p?.reviewData) return null;
    try {
        return p.reviewData() ?? null;
    } catch {
        return null;
    }
}

export async function readSpiralPeriodReview(
    app: App,
    mode: "day" | "week" | "month" = "week",
    offset = 0,
): Promise<SpiralPeriodReview | null> {
    const p = spiralPlugin(app);
    if (!p?.computePeriodReview) return null;
    try {
        const res = await p.computePeriodReview(mode, offset);
        return res && typeof res === "object" ? res : null;
    } catch {
        return null;
    }
}
