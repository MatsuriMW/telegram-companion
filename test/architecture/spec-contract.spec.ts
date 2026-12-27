import { privateCommands } from "../../src/commands/private-command";
import { decodeSnapshot } from "../../src/recall/authorized-snapshot";
import { queryOf } from "../../src/recall/decision-search";
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import * as ts from "typescript";
import { registerObsidianCommands } from "../../src/plugin/register-obsidian-commands";
import { companionHost } from "../support/companion-host";

const read = (p: string) => readFileSync(p, "utf8");
const spec = read("specs/SPEC.md");

function fields(source: string, name: string) {
    const file = ts.createSourceFile(name + ".ts", source, ts.ScriptTarget.Latest, true);
    const keys: string[] = [];
    for (const node of file.statements)
        if (ts.isInterfaceDeclaration(node) && node.name.text === name)
            for (const field of node.members) if (field.name) keys.push(field.name.getText(file));
    assert.ok(keys.length > 0);
    return keys.sort();
}
test("field inventory in the spec covers required and optional settings exactly once", () => {
    for (const [level, file, name] of [
        ["root", "plugin-settings", "PluginSettings"],
        ["tools", "private-tools", "PrivateTools"],
        ["companion", "companion-settings", "CompanionSettings"],
        ["runtime", "companion-runtime-state", "CompanionRuntimeState"],
    ]) {
        const actual = fields(read("src/settings/" + file + ".ts"), name);
        const documented = spec
            .split(/\r?\n/)
            .filter((l) => l.startsWith("| " + level + " |"))
            .flatMap((l) => l.split("|")[3].trim().split(/\s+/));
        assert.deepEqual(documented.sort(), actual);
    }
});

test("host commands and release metadata agree with the runtime specification", (t) => {
    const { plugin } = companionHost(t);
    const commands: string[] = [];
    Object.assign(plugin, { addCommand: ({ id }: { id: string }) => commands.push(id) });
    registerObsidianCommands(plugin);
    const ids = [...spec.matchAll(/^\| `([a-z-]+)` \|/gm)].map((m) => m[1]);
    assert.deepEqual(ids.sort(), commands.sort());
    const manifest = JSON.parse(read("manifest.json"));
    assert.equal(manifest.id, JSON.parse(read("package.json")).name);
    assert.equal(manifest.version, JSON.parse(read("package.json")).version);
    assert.equal(JSON.parse(read("versions.json"))[manifest.version], manifest.minAppVersion);
    assert.equal(manifest.isDesktopOnly, true);
    assert.ok(
        spec.includes("`" + manifest.id + "`") && spec.includes("`" + manifest.minAppVersion + "`"),
    );
    if (process.env.GITHUB_REF_TYPE === "tag")
        assert.equal(process.env.GITHUB_REF_NAME, manifest.version);
});

test("specs, guides, roadmap and README links resolve on disk", () => {
    for (const doc of [
        "specs/SPEC.md",
        "specs/verification.md",
        "README.md",
        "README.zh-CN.md",
        "docs/private-tools.md",
        "docs/getting-started.en.md",
        "docs/getting-started.zh-CN.md",
        "docs/roadmap/future-work.zh-CN.md",
    ]) {
        for (const [, href] of read(doc).matchAll(/\]\(([^)\s]+)\)/g)) {
            if (/^(?:[a-z]+:|#)/i.test(href)) continue;
            assert.ok(
                existsSync(resolve(dirname(doc), decodeURIComponent(href.split("#")[0]))),
                doc + " -> " + href,
            );
        }
    }
});

test("private command inventory, bilingual guides and authorized snapshot example match the parser", () => {
    const ids = [...spec.matchAll(/^\| `\/([a-z0-9_]+)` \|/gm)].map((m) => m[1]);
    assert.deepEqual(ids, [...privateCommands]);
    for (const file of [
        "docs/getting-started.en.md",
        "docs/getting-started.zh-CN.md",
        "docs/private-tools.md",
    ]) {
        const text = read(file);
        for (const command of privateCommands)
            assert.ok(text.includes("/" + command), file + " missing " + command);
    }
    const sample = /```json\r?\n([\s\S]*?)\r?\n```/.exec(read("docs/private-tools.md"))?.[1];
    assert.ok(sample);
    const rows = decodeSnapshot(
        sample,
        "agentDeck",
        "example.json",
        "123456789",
        queryOf("Atlas"),
        Date.parse("2026-01-14T08:01:00Z"),
    );
    assert.equal(rows.length, 1);
    assert.equal(rows[0].ref, "atlas-note-42");
});
