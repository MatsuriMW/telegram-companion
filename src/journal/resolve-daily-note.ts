import { spiralPlugin } from "../integrations/nautilus-spiral";
import { tr } from "../localization/select-interface-language";
import { normalizePath, type App, type moment } from "obsidian";
import {
    appHasDailyNotesPluginLoaded,
    createDailyNote,
    getDailyNoteSettings,
} from "obsidian-daily-notes-interface";

export function resolveDailyNote(app: App, day: ReturnType<typeof moment>) {
    const config = appHasDailyNotesPluginLoaded() ? getDailyNoteSettings() : null;
    const name = config?.format ? day.format(config.format) : "";
    const daily = name
        ? normalizePath(
              [config?.folder, name.endsWith(".md") ? name : name + ".md"]
                  .filter(Boolean)
                  .join("/"),
          )
        : "";
    const path = spiralPlugin(app)?.journalPath?.(day);
    const spiral = path ? normalizePath(path) : "";
    const target = daily || spiral;
    // Obsidian indexes paths on create and rename. A second date cache can miss a note just written.
    const find = () => (target ? app.vault.getFileByPath(target) : null);
    async function ensure() {
        const existing = find();
        if (existing) return existing;
        if (!daily)
            throw new Error(
                tr(
                    "请先启用日记并配置日记路径",
                    "Enable daily notes and configure their path first",
                ),
            );
        const created = await createDailyNote(day);
        const file = created ?? find();
        if (!file) throw new Error(tr("无法创建日记", "Could not create daily note"));
        return file;
    }
    return { daily, spiral, find, ensure };
}
