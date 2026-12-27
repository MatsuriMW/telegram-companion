import type { App } from "obsidian";
import type { JournalDate } from "./collect-journal-context";
import { resolveDailyNote } from "./resolve-daily-note";
import { readVaultSource } from "../platform/read-vault-source";
import { journalDecisions } from "../recall/journal-decisions";
import type { Evidence } from "../recall/decision-search";

export async function readDecisionDays(
    app: App,
    day: JournalDate,
    days: number,
    excluded: string,
    forwardTag: string,
    active: () => boolean,
) {
    const out: Evidence[] = [];
    for (let i = 0; i < days && active(); i++) {
        const at = day.clone().subtract(i, "day");
        const file = resolveDailyNote(app, at).find();
        if (!file || file.extension !== "md") continue;
        try {
            const text = await readVaultSource(app, file, excluded, active);
            out.push(...journalDecisions(text, file.path, at.format("YYYY-MM-DD"), forwardTag));
        } catch {
            continue;
        }
    }
    return out;
}
