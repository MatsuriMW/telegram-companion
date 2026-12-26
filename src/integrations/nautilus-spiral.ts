import { installed } from "./installed-plugin";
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

export interface SpiralPlugin {
    core: SpiralCore;
    settings: SpiralSettings;
    journalDayCutoff?(): number;
    journalPath(day: Moment): string;
    saveData(data: SpiralSettings): Promise<void>;
    capacityText?(): Promise<string>;
    telegramReport?(): Promise<string>;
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
