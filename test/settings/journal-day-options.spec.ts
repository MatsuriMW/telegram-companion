import { test } from "node:test";
import assert from "node:assert/strict";
import { Setting } from "obsidian";
import { companionHost } from "../support/companion-host";
import { renderJournalDayOptions } from "../../src/settings/sections/render-journal-day-options";

test("day boundary is always visible, keeps invalid input feedback and saves only valid times", (t) => {
    const { plugin } = companionHost(t);
    let change!: (value: string) => void;
    let error = "",
        summary = "";
    const inputEl = { classList: { add() {}, remove() {} } };
    const text = {
        inputEl,
        setValue() {
            return this;
        },
        setPlaceholder() {
            return this;
        },
        onChange(fn: typeof change) {
            change = fn;
        },
    };
    const fields = {
        setName() {
            return this;
        },
        setDesc(description: string) {
            summary = description;
            error = "";
            return this;
        },
        addText(fn: (field: typeof text) => void) {
            fn(text);
            return this;
        },
        descEl: {
            querySelector: () =>
                error
                    ? {
                          remove() {
                              error = "";
                          },
                      }
                    : null,
            createDiv: ({ text }: { text: string }) => {
                error = text;
            },
        },
    };
    const saved = t.mock.method(plugin, "saveSettings");
    Object.assign(Setting.prototype, fields);
    t.after(() => {
        for (const key of Object.keys(fields)) Reflect.deleteProperty(Setting.prototype, key);
    });
    renderJournalDayOptions({} as HTMLElement, plugin);
    change("25:00");
    assert.match(error, /HH:MM/);
    assert.equal(saved.mock.callCount(), 0);
    assert.equal(plugin.settings.daily_note_time_cutoff, "00:00");
    change("04:00");
    assert.equal(error, "");
    assert.match(summary, /04:00/);
    assert.equal(plugin.settings.daily_note_time_cutoff, "04:00");
    assert.equal(saved.mock.callCount(), 1);
});
