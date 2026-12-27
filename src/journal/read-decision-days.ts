import type { App } from "obsidian";
import type { JournalDate } from "./collect-journal-context";
import { resolveDailyNote } from "./resolve-daily-note";
import { readVaultSource } from "../platform/read-vault-source";

export interface JournalDayText {
    path: string;
    date: string;
    text: string;
}

export async function readDecisionDays(
    app: App,
    day: JournalDate,
    days: number,
    excluded: string,
    active: () => boolean,
): Promise<JournalDayText[]> {
    const out: JournalDayText[] = [];
    for (let i = 0; i < days && active(); i++) {
        const at = day.clone().subtract(i, "day");
        const file = resolveDailyNote(app, at).find();
        if (!file || file.extension !== "md") continue;
        try {
            const text = await readVaultSource(app, file, excluded, active);
            out.push({ path: file.path, date: at.format("YYYY-MM-DD"), text });
        } catch {
            continue;
        }
    }
    return out;
}
