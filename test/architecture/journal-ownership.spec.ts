import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import * as ts from "typescript";

function violations(path: string, source: string) {
    const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
    const problems: string[] = [];
    function visit(node: ts.Node) {
        if (
            ts.isStringLiteral(node) &&
            node.text === "obsidian-daily-notes-interface" &&
            path !== "src/journal/resolve-daily-note.ts"
        )
            problems.push("daily notes adapter");
        if (
            (ts.isIdentifier(node) || ts.isStringLiteral(node)) &&
            ["dayCutoff", "journalDayCutoff"].includes(node.text) &&
            !ts.isPropertySignature(node.parent) &&
            !ts.isMethodSignature(node.parent) &&
            path !== "src/journal/journal-day.ts"
        )
            problems.push("cutoff policy");
        ts.forEachChild(node, visit);
    }
    visit(file);
    return problems;
}
test("daily note access and Spiral day policy stay in their owners", () => {
    function check(dir: string) {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
            const path = dir + "/" + entry.name;
            if (entry.isDirectory()) check(path);
            else if (path.endsWith(".ts"))
                assert.deepEqual(violations(path, readFileSync(path, "utf8")), [], path);
        }
    }
    check("src");
});
test("recognizes aliases, dynamic imports and bracket access", () => {
    for (const source of [
        'import {getDailyNote as find} from "obsidian-daily-notes-interface"',
        'import("obsidian-daily-notes-interface")',
        's?.["dayCutoff"]',
        "spiral?.journalDayCutoff?.()",
    ]) {
        assert.equal(violations("src/telegram/routing/execute-text-action.ts", source).length, 1);
    }
    assert.deepEqual(violations("src/journal/journal-day.ts", "s.dayCutoff"), []);
});
