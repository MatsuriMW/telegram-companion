import { test } from "node:test";
import assert from "node:assert/strict";
import { moment } from "obsidian";
import { digestJournal } from "../../src/journal/journal-digest";
import { journalDayAt } from "../../src/journal/journal-day";
import { appendMessage } from "../../src/capture/insert-note-content";

const seed = Number(process.env.FUZZ_SEED ?? 20261227);
test("journal budgets, header isolation, line endings and local day boundary, seed " + seed, () => {
    assert.ok(Number.isSafeInteger(seed));
    let state = seed >>> 0;
    const random = (limit: number) => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return Math.floor((state / 4294967296) * limit);
    };
    for (let run = 0; run < 500; run++) {
        const eol = random(2) ? "\n" : "\r\n";
        const front = (random(2) ? "\uFEFF" : "") + ["---", "hidden: value", "---", ""].join(eol);
        const fence = random(2) ? "~~~" : "```";
        const rows = Array.from({ length: 1 + random(35) }, (_, i) => "- TODO entry " + i);
        const note =
            front +
            rows
                .flatMap((row) => ["---", row, fence, "- DONE hidden", fence, "  - child"])
                .join(eol);
        const limit = random(40);
        assert.equal(digestJournal(note, limit), rows.slice(0, limit).join("\n"));
        assert.equal(appendMessage(note, "one\ntwo"), note + eol + "one" + eol + "two");
        const at = moment([2024 + random(4), random(12), 1 + random(28), random(24), random(60)]);
        const before = at.valueOf();
        const cutoff = random(1441);
        const expected = at.toDate();
        if (expected.getHours() * 60 + expected.getMinutes() < cutoff)
            expected.setDate(expected.getDate() - 1);
        assert.equal(
            journalDayAt(at, cutoff).format("YYYY-MM-DD"),
            moment(expected).format("YYYY-MM-DD"),
        );
        assert.equal(at.valueOf(), before);
    }
});
