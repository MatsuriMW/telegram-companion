import assert from "node:assert/strict";
import { test } from "node:test";
import { moment } from "obsidian";
import { companionHost } from "../support/companion-host";

test("weekly context runs oldest first while chat keeps calendar gaps and question order", async (t) => {
    const { co, put } = companionHost(t);
    const day = moment("2026-01-07");
    for (const date of ["01", "04", "07"]) put("Daily/2026-01-" + date + ".md", "- entry " + date);
    const labels = (texts: string[]) => texts.map((s) => s.slice(-2));
    assert.deepEqual(labels(await co.journal.collect(day, "week")), [
        "01",
        "",
        "",
        "04",
        "",
        "",
        "07",
    ]);
    for (const purpose of ["chat", "ask"] as const) {
        const days = await co.journal.collect(day, purpose);
        assert.deepEqual(labels(days), ["07", "", "", "04", "", "", "01"]);
        assert.match(days[0], /（今天）/);
    }
});
