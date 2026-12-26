import { test } from "node:test";
import assert from "node:assert/strict";
import { posix } from "node:path";
import { readFileSync, readdirSync } from "node:fs";
import * as ts from "typescript";

const route = "src/telegram/routing/choose-text-action";
const entry = "src/plugin/telegram-companion-plugin";
function canonical(path: string) {
    return posix
        .normalize(path.replace(/\\/g, "/"))
        .toLowerCase()
        .replace(/\.[cm]?[jt]s$/, "");
}
function violations(path: string, source: string) {
    const from = canonical(path);
    const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
    const problems: string[] = [];
    function check(specifier: ts.Expression) {
        if (!ts.isStringLiteralLike(specifier)) return;
        const name = specifier.text.replace(/\\/g, "/");
        const to = canonical(name.startsWith(".") ? posix.join(posix.dirname(from), name) : name);
        if (from === "src/journal/collect-journal-context" && to.startsWith("src/chat/"))
            problems.push(to);
        if (to === entry && !/^src\/(plugin|settings)\//.test(from)) problems.push(to);
        if (
            from === route &&
            !/^src\/(chat\/(match-quick-reply|recognize-chat-intent)|commands\/(builtin-actions|custom-command|match-custom-command)|settings\/companion-settings)$/.test(
                to,
            )
        )
            problems.push(to);
        if (
            from.startsWith("src/retrieval/") &&
            (to.startsWith("src/capture/") || to === "src/journal/resolve-daily-note")
        )
            problems.push(to);
    }
    function visit(n: ts.Node) {
        if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier)
            check(n.moduleSpecifier);
        if (ts.isExternalModuleReference(n)) check(n.expression);
        if (ts.isImportTypeNode(n) && ts.isLiteralTypeNode(n.argument)) check(n.argument.literal);
        if (
            ts.isCallExpression(n) &&
            n.arguments.length &&
            (n.expression.kind === ts.SyntaxKind.ImportKeyword ||
                (ts.isIdentifier(n.expression) && n.expression.text === "require"))
        )
            check(n.arguments[0]);
        if (
            from === route &&
            ts.isIdentifier(n) &&
            ["Date", "window", "fetch", "globalThis"].includes(n.text)
        )
            problems.push(n.text);
        ts.forEachChild(n, visit);
    }
    visit(file);
    return problems;
}
test("application code does not depend on the plugin entry, pure routing stays isolated", () => {
    for (const path of readdirSync("src", { recursive: true, encoding: "utf8" }).filter((p) =>
        p.endsWith(".ts"),
    )) {
        const file = posix.join("src", path);
        assert.deepEqual(violations(file, readFileSync(file, "utf8")), [], file);
    }
});
test("host imports cannot bypass policy using re-exports, baseUrl or Windows separators", () => {
    for (const snippet of [
        'import type Plugin from "../plugin/telegram-companion-plugin"',
        'export {\r\n default as Plugin\r\n} from "src/PLUGIN/telegram-companion-plugin.ts"',
        'require("..\\\\plugin\\\\telegram-companion-plugin")',
        'import("src/chat/../plugin/telegram-companion-plugin")',
        'type P=typeof import("src/plugin/telegram-companion-plugin.js")',
        'import Plugin = require("../plugin/telegram-companion-plugin")',
    ])
        assert.deepEqual(violations("src\\chat\\compose-reply.ts", snippet), [entry]);
    assert.equal(violations(route, 'import "../delivery/send-owner-message"').length, 1);
    assert.equal(violations(route, "Date.now()").length, 1);
    assert.equal(
        violations("src/retrieval/read.ts", 'import "src/capture/save-message"').length,
        1,
    );
    assert.deepEqual(
        violations(
            "src/retrieval/read.ts",
            "export function query(read:()=>string){return read()}",
        ),
        [],
    );
});
