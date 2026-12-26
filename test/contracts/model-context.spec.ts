import assert from "node:assert/strict";
import { composeReply } from "../../src/chat/compose-reply";
import { askWithJournal } from "../../src/commands/ask-with-journal";
import { summarizeDay } from "../../src/journal/summarize-day";
import { test } from "node:test";
import { moment } from "obsidian";
import { companionHost } from "../support/companion-host";

for (const eol of ["\n", "\r\n"]) {
    test(
        "all four model inputs respect section boundaries and budgets " + JSON.stringify(eol),
        async (t) => {
            const h = companionHost(t);
            const { co } = h;
            const header = ["---", "hidden-field: tired MOCK_METADATA", "---", ""].join(eol);
            h.put(co.cfg.profilePath, header + "- Profile");
            co.cfg.personaOn = true;
            h.put(co.cfg.personaPath, header + "Persona");
            co.cfg.extraNotes = "Reference.md";
            h.put(co.cfg.extraNotes, header + "Reference");
            h.put(moment().subtract(1, "day").format("[Daily/]YYYY-MM-DD[.md]"), header + "prior");
            h.put(
                moment().format("[Daily/]YYYY-MM-DD[.md]"),
                header +
                    [
                        "- lead",
                        "---",
                        "<!-- agent-deck:section:done:heading -->",
                        "- DONE alpha",
                        "---",
                        "- DOING bravo",
                        "---",
                        "- TODO charlie",
                        ...Array.from({ length: 220 }, (_, i) => "- row_" + (i + 5) + "!"),
                    ].join(eol),
            );
            await summarizeDay(co);
            await askWithJournal(co, "ask");
            await composeReply(co, "hello");
            await co.profile.profileUpdate();
            assert.equal(h.prompts.length, 4);
            for (const [i, prompt] of h.prompts.entries()) {
                assert.doesNotMatch(prompt, /MOCK_METADATA|agent-deck:section/);
                assert.match(prompt, /DONE alpha\n- DOING bravo\n- TODO charlie/);
                const limit = [220, 120, 120, 80][i];
                assert.ok(prompt.includes("row_" + limit + "!"));
                assert.ok(!prompt.includes("row_" + (limit + 1) + "!"));
            }
        },
    );
}
