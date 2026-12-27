import { digestJournal } from "../../src/journal/journal-digest";
import { bodyOffset } from "../../src/journal/markdown-frontmatter";
import {
    insertMessageAtTop,
    insertMessageAfterHeading,
    insertMessage,
} from "../../src/capture/insert-note-content";
import { companionHost } from "../support/companion-host";
import { test } from "node:test";
import assert from "node:assert/strict";

for (const eol of ["\n", "\r\n"]) {
    test("delimiters, fences, tasks and inline content " + JSON.stringify(eol), () => {
        const first = [
            "\uFEFF---",
            "- hidden",
            "---",
            "- a --- b",
            "---",
            "   - TODO task",
            "\t- child",
            "<!-- agent-deck:layout:start -->",
            "````js",
            "```",
            "- TODO sample",
            "````",
            "~~~",
            "- DONE sample",
            "~~~",
            "- ![[image]]",
            "^anchor",
            "- DONE task",
            "- DONE task",
            "---",
            "tail",
        ];
        const note = first.join(eol);
        assert.equal(digestJournal(note, 3), "- a --- b\n   - TODO task\n- DONE task");
        assert.equal(
            digestJournal(note, 10),
            "- a --- b\n   - TODO task\n- DONE task\n- DONE task\ntail",
        );
        assert.equal(
            digestJournal(note.split(eol + "---" + eol).join(eol + "---" + eol + "---" + eol), 10),
            digestJournal(note, 10),
        );
        assert.equal(digestJournal("a".repeat(141), 1), "a".repeat(140) + "…");
    });
    test("top insertion preserves BOM, YAML and newlines " + JSON.stringify(eol), async (t) => {
        const h = companionHost(t);
        const prefix = ["\uFEFF---", "---", ""].join(eol);
        for (const [start, end] of [
            [prefix, "body"],
            [prefix.trimEnd(), ""],
            ["\uFEFF", "body"],
        ]) {
            const original = start + end;
            const file = h.put("file.md", original);
            await insertMessageAtTop(h.plugin.app.vault, "new", file);
            const newline = original.includes("\r\n") ? "\r\n" : "\n";
            assert.equal(
                h.notes.get(file.path),
                start + (start.endsWith("---") ? newline : "") + "new" + newline + end,
            );
        }
    });
}
test("unclosed header is neither exposed nor edited", async (t) => {
    const h = companionHost(t);
    const text = "---\nhidden";
    const file = h.put("file.md", text);
    assert.equal(bodyOffset(text), null);
    assert.equal(digestJournal(text, 10), "");
    await assert.rejects(insertMessageAtTop(h.plugin.app.vault, "new", file));
    assert.equal(h.notes.get(file.path), text);
});

test("inline backtick runs at the start of a line never hide following tasks", () => {
    for (const start of ["```phrase```", "- ````phrase````", "* ```a`b"]) {
        assert.equal(digestJournal(start + "\r\n- TODO keep", 2), start + "\n- TODO keep");
    }
    assert.equal(digestJournal("~~~a`b\nhidden\n~~~\nkeep", 3), "keep");
});

test("appends and heading writes isolate YAML, preserve CRLF and reject incomplete headers", async (t) => {
    const h = companionHost(t);
    const vault = h.plugin.app.vault;
    const prefix = "\uFEFF---\r\n## Inbox\r\n---\r\n";
    const body = "~~~\r\n## Inbox\r\n~~~\r\n## Inbox\r\nold";
    const file = h.put("day.md", prefix + body);
    await insertMessageAfterHeading(vault, "a\nb", file, "## Inbox");
    await insertMessage(vault, "c", file);
    assert.equal(h.notes.get(file.path), prefix + body + "\r\na\r\nb\r\nc");
    h.put(file.path, "---\nprivate");
    await assert.rejects(insertMessage(vault, "new", file));
    await assert.rejects(insertMessageAfterHeading(vault, "new", file, "## Inbox"));
    assert.equal(h.notes.get(file.path), "---\nprivate");
});

test("mood budget stops inside a busy day", async (t) => {
    const { put, co } = companionHost(t);
    const day = co.journal.dayAt();
    put(day.clone().subtract(1, "day").format("[Daily/]YYYY-MM-DD[.md]"), "tired\n".repeat(50));
    assert.equal((await co.journal.recentMoods(day, () => true)).length, 12);
});
