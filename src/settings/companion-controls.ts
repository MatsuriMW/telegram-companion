import type TelegramCompanionPlugin from "../plugin/telegram-companion-plugin";
import type { CompanionSettings } from "./companion-settings";
import { Setting } from "obsidian";

type BoolKey = {
    [K in keyof CompanionSettings]: CompanionSettings[K] extends boolean ? K : never;
}[keyof CompanionSettings];
type TextKey = {
    [K in keyof CompanionSettings]: string extends CompanionSettings[K] ? K : never;
}[keyof CompanionSettings];
type NumKey = {
    [K in keyof CompanionSettings]: CompanionSettings[K] extends number ? K : never;
}[keyof CompanionSettings];

export function companionControls(
    containerEl: HTMLElement,
    plugin: TelegramCompanionPlugin,
    redraw: () => void,
) {
    const co = plugin.companion;
    const cc = co.cfg;
    // 设置一改，下一次就重新从主后端试起
    const save = () => {
        co.modelChanged();
        return plugin.saveSettings();
    };
    const toggle = (name: string, desc: string, key: BoolKey) =>
        new Setting(containerEl)
            .setName(name)
            .setDesc(desc)
            .addToggle((t) =>
                t.setValue(!!cc[key]).onChange(async (v) => {
                    cc[key] = v;
                    await save();
                    if (key === "enabled") plugin.syncMenuSoon();
                }),
            );
    const text = (name: string, desc: string, key: TextKey, placeholder = "", secret = false) =>
        new Setting(containerEl)
            .setName(name)
            .setDesc(desc)
            .addText((t) => {
                t.setPlaceholder(placeholder)
                    .setValue(String(cc[key] ?? ""))
                    .onChange(async (v) => {
                        cc[key] = v.trim();
                        await save();
                    });
                if (secret) t.inputEl.type = "password";
            });
    const num = (name: string, desc: string, key: NumKey) =>
        new Setting(containerEl)
            .setName(name)
            .setDesc(desc)
            .addText((t) =>
                t.setValue(String(cc[key])).onChange(async (v) => {
                    const n = +v;
                    if (Number.isFinite(n) && n > 0) {
                        cc[key] = n;
                        await save();
                    }
                }),
            );

    return { containerEl, plugin, redraw, co, cc, save, toggle, text, num };
}
export type CompanionControls = ReturnType<typeof companionControls>;
