import assert from "node:assert/strict";
import { test } from "node:test";
import { placeTaskLines, pauseDoingTasks } from "../../src/capture/place-journal-tasks";
import { companionHost } from "../support/companion-host";

for (const eol of ["\n", "\r\n"])
    test("task placement and pause preserve " + JSON.stringify(eol), async (t) => {
        const { plugins, plugin, put, notes } = companionHost(t);
        plugins["done-to-top"] = {
            core: {
                parse: (text: string) => ({ blocks: [{ lines: text.split("\n") }] }),
                normalizeKeyword: (line: string) => line,
                zoneOf: () => "DOING",
                mark: (line: string) => line.replace("DOING", "TODO"),
                place: (text: string, lines: string[]) => ({ text: [...lines, text].join("\n") }),
            },
        };
        const file = put("day.md", ["notes", "  - DOING nested"].join(eol));
        await placeTaskLines(plugin.app, plugin.app.vault, file, "- DOING 10:00 top\r\n  child", 1);
        assert.equal(
            notes.get(file.path),
            ["- DOING 10:00 top", "  child", "notes", "  - DOING nested"].join(eol),
        );
        await pauseDoingTasks(plugin.app, plugin.app.vault, file);
        assert.equal(
            notes.get(file.path),
            ["- TODO 10:00 top", "  child", "notes", "  - TODO nested"].join(eol),
        );
    });

test("pause handles more than twenty tasks without touching YAML or sample code", async (t) => {
    const { plugin, put, plugins, notes } = companionHost(t);
    plugins["done-to-top"] = {
        core: {
            mark: (line: string) => line.replace("DOING", "TODO"),
            place: (data: string, lines: string[]) => ({ text: [...lines, data].join("\n") }),
        },
    };
    const head = "---\n- DOING private\n---\n";
    const fence = "~~~\n- DOING example\n~~~";
    const file = put("day.md", head + fence + "\n" + "- DOING work\n".repeat(25));
    await pauseDoingTasks(plugin.app, plugin.app.vault, file);
    const result = notes.get(file.path)!;
    assert.ok(result.startsWith(head));
    assert.ok(result.includes(fence));
    assert.equal(result.match(/TODO work/g)?.length, 25);
});
