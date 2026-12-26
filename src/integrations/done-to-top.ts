import { installed } from "./installed-plugin";
import type { App } from "obsidian";
export interface ZonesCore {
    parse(text: string): { blocks: { lines: string[]; sep?: boolean }[] };
    normalizeKeyword(line: string, keepCase: boolean): string;
    zoneOf(line: string): string | null;
    place(text: string, block: string[], zone: string): { text: string };
    mark(line: string, zone: string): string;
}

/** done-to-top: keeps DONE / DOING / TODO zones in the daily note. */
export function zonesCore(app: App): ZonesCore | null {
    return installed<{ core?: ZonesCore }>(app, "done-to-top")?.core ?? null;
}
