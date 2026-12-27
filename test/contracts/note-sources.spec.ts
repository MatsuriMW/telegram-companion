import { test } from "node:test";
import assert from "node:assert/strict";
import { companionHost } from "../support/companion-host";
import { extraNotesText } from "../../src/profile/read-reference-notes";
import { todayStatus } from "../../src/journal/today-task-status";
import { moment } from "obsidian";

test("other windows supply Markdown notes without sharing Obsidian constructors", async (t) => {
    const { co, plugin, put } = companionHost(t);
    const f = put("Other.md", "---\nprivate: value\n---\nVisible");
    const other = { ...f, name: "Other.md" };
    t.mock.method(plugin.app.vault, "getAbstractFileByPath", () => ({
        children: [other, { extension: "png", name: "Z.png" }],
    }));
    co.cfg.personaOn = true;
    co.cfg.personaPath = "People";
    co.cfg.extraNotes = "People";
    assert.equal(await co.persona.personaText(), "Visible");
    assert.match(await extraNotesText(plugin.app, co.cfg), /Visible/);
    co.cfg.personaPath = "";
    assert.deepEqual(co.persona.personaFiles(), []);
});

test("task fallback ignores metadata and fenced examples", async (t) => {
    const { plugin, co, put } = companionHost(t);
    put(
        moment().format("[Daily/]YYYY-MM-DD[.md]"),
        "---\n- DONE private\n---\n~~~\n- DOING example\n~~~\n- DONE actual",
    );
    assert.deepEqual(await todayStatus(plugin.app, co.journal), {
        doing: [],
        done: 1,
        lastDone: "actual",
    });
});
