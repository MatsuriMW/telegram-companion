import { test } from "node:test";
import assert from "node:assert/strict";
import { moment } from "obsidian";
import { companionHost } from "../support/companion-host";

test("queued sleep captures, marks, pauses and summarizes a single journal across New Year", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: new Date(2027, 0, 1, 9) });
    const h = companionHost(t, { daily_note_time_cutoff: "07:00" });
    const yesterday = "Daily/2026-12-31.md";
    const today = "Daily/2027-01-01.md";
    h.put(yesterday, "- DOING project");
    h.put(today, "- DOING unrelated");
    const events: string[] = [];
    h.plugins["nautilus-spiral"] = {
        settings: { dayCutoff: 7 },
        core: {},
        journalDayCutoff: () => 8,
        journalPath: () => today,
        markDay: async () => {
            events.push("mark");
            assert.match(h.notes.get(yesterday)!, /07:30/);
            h.daily.instance.options.folder = "Changed";
            return "receipt";
        },
    };
    h.plugins["done-to-top"] = {
        core: {
            parse: (line: string) => ({ blocks: [{ lines: [line] }] }),
            normalizeKeyword: (line: string) => line,
            zoneOf: () => null,
            mark: (line: string) => {
                events.push("pause");
                return line.replace("DOING", "TODO");
            },
            place: (data: string, block: string[]) => ({ text: data + "\n" + block.join("\n") }),
        },
    };
    await h.receive("睡了", { date: moment("2027-01-01T07:30").unix() });
    assert.deepEqual(events, ["mark", "pause"]);
    assert.equal(h.notes.get(today), "- DOING unrelated");
    assert.match(h.prompts[0], /2026-12-31/);
    assert.match(h.prompts[0], /TODO project/);
    assert.doesNotMatch(h.prompts[0], /unrelated/);
    assert.equal(h.calls.filter((c) => c.payload.text === "receipt").length, 1);
});
test("custom captures stay separate, but slash tasks still follow the journal day", async (t) => {
    const h = companionHost(t, {
        is_custom_file: true,
        custom_file_path: "Inbox.md",
        daily_note_time_cutoff: "04:00",
    });
    const date = moment("2026-01-01T03:59").unix();
    await h.receive("todo custom", { date });
    await h.receive("/task daily", {
        date,
        entities: [{ type: "bot_command", offset: 0, length: 5 }],
    });
    assert.equal(h.notes.get("Inbox.md"), "todo custom");
    assert.equal(h.notes.get("Daily/2025-12-31.md"), "- [ ] daily");
});
