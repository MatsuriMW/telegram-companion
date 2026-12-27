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
        if (
            to === "src/commands/command-recipes" &&
            !["src/settings/render-command-editor", "src/settings/plugin-settings-tab"].includes(
                from,
            )
        )
            problems.push(to);
        if (to === entry && !/^src\/(plugin|settings)\//.test(from)) problems.push(to);
        if (
            from === route &&
            !/^src\/(chat\/(match-quick-reply|recognize-chat-intent)|commands\/(builtin-actions|custom-command|match-custom-command|private-command)|settings\/companion-settings)$/.test(
                to,
            )
        )
            problems.push(to);
        if (
            /^src\/(recall|links)\//.test(from) &&
            !/^(?:obsidian|src\/(?:recall|links)\/|src\/(?:settings\/private-tools|journal\/markdown-(?:lines|frontmatter)|commands\/private-command|localization\/select-interface-language)$)/.test(
                to,
            ) &&
            !(from === "src/links/read-public-source" && to === "src/platform/public-text-request")
        )
            problems.push(to);
        if (to === "src/platform/public-text-request" && from !== "src/links/read-public-source")
            problems.push(to);
        if (to === "src/models/cited-summary" && from !== "src/telegram/commands/private-queries")
            problems.push(to);
    }
    const hostTypes = new Set(["TFile", "TFolder", "MarkdownView"]);
    function visit(n: ts.Node) {
        if (
            /^src\/(recall|links)\//.test(from) &&
            ts.isIdentifier(n) &&
            [
                "fetch",
                "requestUrl",
                "XMLHttpRequest",
                "WebSocket",
                "nodeRequire",
                "console",
                "eval",
            ].includes(n.text)
        )
            problems.push(n.text);
        if (
            (from === "src/telegram/commands/private-queries" ||
                from === "src/models/cited-summary") &&
            (ts.isIdentifier(n) || ts.isStringLiteralLike(n)) &&
            [
                "llm",
                "llmFull",
                "runner",
                "FallbackRunner",
                "sendOwnerMessage",
                "pushInsight",
                "fetch",
                "requestUrl",
            ].includes(n.text)
        )
            problems.push(n.text);
        if (ts.isImportSpecifier(n) && n.propertyName && hostTypes.has(n.propertyName.text))
            hostTypes.add(n.name.text);
        if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.InstanceOfKeyword) {
            const right = n.right;
            const name = ts.isPropertyAccessExpression(right)
                ? right.name.text
                : ts.isElementAccessExpression(right) &&
                    ts.isStringLiteralLike(right.argumentExpression)
                  ? right.argumentExpression.text
                  : right.getText(file);
            if (hostTypes.has(name)) problems.push("host instanceof");
        }
        if (
            ts.isStringLiteralLike(n) &&
            /^(node:)?child_process$/.test(n.text) &&
            from !== "src/platform/desktop-process-environment"
        )
            problems.push("desktop process adapter");
        if (
            from.startsWith("src/telegram/") &&
            ts.isCallExpression(n) &&
            ts.isPropertyAccessExpression(n.expression) &&
            n.expression.expression.getText(file) === "console" &&
            n.arguments.some((arg) => !ts.isStringLiteralLike(arg))
        )
            problems.push("Telegram log data");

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
    assert.equal(violations("src/recall/read.ts", 'import "src/capture/save-message"').length, 1);
    assert.deepEqual(
        violations("src/recall/read.ts", "export function query(read:()=>string){return read()}"),
        [],
    );
});

test("platform ownership rejects aliases, bracket access and indirect process loads", () => {
    for (const code of [
        "x instanceof TFile",
        "x instanceof O.TFolder",
        "x instanceof O['TFile']",
        "import {TFile as File} from 'obsidian'; x instanceof File",
        "require('child_process')",
        "import('node:child_process')",
        "window?.require?.('child_process')",
        "console.error(error)",
        "console?.warn?.('failed', error)",
        "console.warn(`error ${err.message}`)",
    ])
        assert.ok(violations("src\\telegram\\poll-updates.ts", code).length, code);
    assert.deepEqual(
        violations("src/platform/desktop-process-environment.ts", "nodeRequire('child_process')"),
        [],
    );
    assert.deepEqual(
        violations("src/telegram/poll-updates.ts", "console.error('failed'); x instanceof Error"),
        [],
    );
});

test("only settings may introduce recipes, routing and defaults consume saved commands", () => {
    const recipes = "src/commands/command-recipes";
    for (const file of [
        "src/settings/plugin-settings.ts",
        "src/telegram/commands/command-help.ts",
        "src/commands/match-custom-command.ts",
        "src/plugin/companion-runtime.ts",
    ])
        assert.deepEqual(violations(file, 'import("src/commands/command-recipes")'), [recipes]);
    assert.deepEqual(
        violations(
            "src/settings/render-command-editor.ts",
            'import {commandRecipes} from "../commands/command-recipes"',
        ),
        [],
    );
});

test("readers cannot write or dispatch, consent cannot route through fallback or another recipient", () => {
    for (const path of ["src/recall/source.ts", "src\\links\\source.ts"]) {
        for (const code of [
            'import "src/capture/save-message"',
            'export * from "src/models/model-backends"',
            'require("https")',
            'import("src/telegram/commands/private-queries")',
            "window.fetch(url)",
            "requestUrl(url)",
            "console.log(result)",
        ])
            assert.ok(violations(path, code).length, code);
    }
    for (const code of [
        "co.llm(prompt)",
        'co?.["llmFull"](s)',
        "sendOwnerMessage(bot,id,html)",
        "new FallbackRunner()",
    ])
        assert.ok(violations("src/models/cited-summary.ts", code).length);
    assert.ok(
        violations(
            "src/telegram/routing/execute-text-action.ts",
            'import "src/platform/public-text-request"',
        ).length,
    );
    assert.deepEqual(
        violations("src/links/read-public-source.ts", 'import "../platform/public-text-request"'),
        [],
    );
});
