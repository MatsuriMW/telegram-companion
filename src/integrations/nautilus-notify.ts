import { installed } from "./installed-plugin";
import type { moment, App } from "obsidian";
import type { InlineKeyboardMarkup } from "grammy/types";
type Moment = ReturnType<typeof moment>;

export interface NotifyPlugin {
    settings: { staleDays?: number };
    onTgCallback?(
        data: string,
    ): Promise<{ toast?: string; edit?: string; markup?: InlineKeyboardMarkup }>;
    pushWorkout?(): Promise<unknown>;
    pushStale?(): Promise<boolean>;
    pushCards?(): Promise<boolean>;
    pushInsight?(manual?: boolean): Promise<unknown>;
    companionFacts?(day: Moment, scope: "chat" | "day" | "week"): Promise<string[]>;
}

/** nautilus-notify: pushes reminders through this bot and supplies extra facts. */
export function notifyPlugin(app: App): NotifyPlugin | null {
    return installed<NotifyPlugin>(app, "nautilus-notify");
}
