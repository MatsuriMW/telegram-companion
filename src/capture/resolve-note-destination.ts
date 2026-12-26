import { getOrCreateNote } from "./get-or-create-note";
import type { TGInboxSettings } from "../settings/plugin-settings";
import { journalDay } from "../journal/journal-day";
import { resolveDailyNote } from "../journal/resolve-daily-note";
import { type App, moment } from "obsidian";
import { generatePath } from "./render-note-path";
import type { MessageUpdate } from "../telegram/inbound-message";
const TASK_COMMAND_PREFIX = "/task";

export async function resolveMessageDestination(
    app: App,
    settings: TGInboxSettings,
    msg: MessageUpdate,
) {
    const day = journalDay(app, settings.daily_note_time_cutoff, moment(msg.date * 1000));
    if (settings.is_custom_file && settings.custom_file_path && !isTask(msg)) {
        return {
            file: await getOrCreateNote(app.vault, generatePath(msg, settings)),
            day,
            daily: false,
        };
    }
    return { file: await resolveDailyNote(app, day).ensure(), day, daily: true };
}

export function isTask(msg: MessageUpdate): boolean {
    const text = msg.text || "";
    const trimmed = text.trim().toLowerCase();
    return trimmed === TASK_COMMAND_PREFIX || trimmed.startsWith(TASK_COMMAND_PREFIX + " ");
}
