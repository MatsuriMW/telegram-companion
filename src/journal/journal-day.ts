import { spiralPlugin } from "../integrations/nautilus-spiral";
import { moment, type App } from "obsidian";

export function localCutoff(value: string): number | null {
    const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(value);
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

export function journalPolicy(app: App, configured: string) {
    const spiral = spiralPlugin(app);
    const local = localCutoff(configured) ?? 0;
    const explicit = spiral?.journalDayCutoff?.();
    const valid = (hours?: number | null): hours is number =>
        typeof hours === "number" && hours >= 0 && hours <= 24;
    const hours = valid(explicit) ? explicit : spiral?.settings?.dayCutoff;
    const minutes = valid(hours) ? Math.ceil(hours * 60) : local;
    return { minutes, local, fromSpiral: valid(hours) };
}

export function journalDayAt(at: ReturnType<typeof moment>, minutes: number) {
    const date = at.clone();
    if (date.hours() * 60 + date.minutes() < minutes) date.subtract(1, "day");
    return date.startOf("day");
}

export function journalDay(app: App, configured: string, at = moment()) {
    return journalDayAt(at, journalPolicy(app, configured).minutes);
}
