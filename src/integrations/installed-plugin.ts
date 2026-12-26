import type { App } from "obsidian";
// Optional integrations. When these community plugins by the same author are
// installed, the bot does a little more (day boundaries, sleep / workout facts,
// task zones). Every accessor returns null when the plugin is absent, and the
// rest of the code must keep working in that case.
// The interfaces list only what this plugin calls; methods added in later
// versions of those plugins are optional and checked before use.

// `app.plugins` is not part of the public typings.
export function installed<T>(app: App, id: string): T | null {
    const all = (app as App & { plugins?: { plugins?: Record<string, unknown> } }).plugins?.plugins;
    return (all?.[id] as T | undefined) ?? null;
}
