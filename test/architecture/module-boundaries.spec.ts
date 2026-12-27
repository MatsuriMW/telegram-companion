import { test } from "node:test";
import assert from "node:assert/strict";
import { posix } from "node:path";
import { readFileSync, readdirSync } from "node:fs";
import * as ts from "typescript";

const route = "src/dispatch/choose-text-action";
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
            ![
                "src/settings/sections/render-command-editor",
                "src/settings/plugin-settings-tab",
            ].includes(from)
        )
            problems.push(to);
        if (to === entry && !/^src\/(plugin|settings)\//.test(from)) problems.push(to);
        if (from.startsWith("src/settings/") && /^src\/(?:telegram|dispatch)\//.test(to))
            problems.push("settings->" + to);
        if (from.startsWith("src/dispatch/") && (to === "grammy" || to.startsWith("src/telegram/")))
            problems.push("dispatch->" + to);
        if (
            from.startsWith("src/channels/") &&
            !/^src\/(?:channels|localization|platform)\//.test(to)
        )
            problems.push("channels->" + to);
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
            (from.startsWith("src/telegram/") || from.startsWith("src/channels/")) &&
            ts.isCallExpression(n) &&
            ts.isPropertyAccessExpression(n.expression) &&
            n.expression.expression.getText(file) === "console" &&
            n.arguments.some((arg) => !ts.isStringLiteralLike(arg))
        )
            problems.push("Telegram log data");
        if (
            from !== "src/telegram/delivery/send-safe-html" &&
            ts.isPropertyAssignment(n) &&
            ((ts.isIdentifier(n.name) && n.name.text === "parse_mode") ||
                (ts.isStringLiteralLike(n.name) && n.name.text === "parse_mode") ||
                (ts.isComputedPropertyName(n.name) &&
                    ts.isStringLiteralLike(n.name.expression) &&
                    n.name.expression.text === "parse_mode")) &&
            ts.isStringLiteralLike(n.initializer) &&
            n.initializer.text === "HTML"
        )
            problems.push("raw parse_mode HTML");
        if (
            from.startsWith("src/settings/") &&
            from !== "src/settings/persist-plugin-settings" &&
            ((ts.isIdentifier(n) &&
                ["saveData", "saveSettings"].includes(n.text) &&
                !ts.isPropertySignature(n.parent) &&
                !ts.isMethodSignature(n.parent) &&
                !(ts.isPropertyAccessExpression(n.parent) && n.parent.name === n)) ||
                (ts.isPropertyAccessExpression(n) &&
                    ["saveData", "saveSettings"].includes(n.name.text)) ||
                (ts.isElementAccessExpression(n) &&
                    ts.isStringLiteralLike(n.argumentExpression) &&
                    ["saveData", "saveSettings"].includes(n.argumentExpression.text)))
        )
            problems.push("settings direct save");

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
    const scanner = ts.createScanner(
        ts.ScriptTarget.Latest,
        false,
        ts.LanguageVariant.Standard,
        source,
    );
    for (let tok = scanner.scan(); tok !== ts.SyntaxKind.EndOfFileToken; tok = scanner.scan()) {
        if (
            tok !== ts.SyntaxKind.SingleLineCommentTrivia &&
            tok !== ts.SyntaxKind.MultiLineCommentTrivia
        )
            continue;
        for (const rawLine of scanner.getTokenText().split(/\r?\n/)) {
            const line = rawLine
                .replace(/^\s*(?:\/\/|\/\*+|\*)\s?/, "")
                .replace(/\*\/\s*$/, "")
                .trim();
            if (/@ts-(?:ignore|nocheck)\b/.test(line)) {
                problems.push("banned ts directive");
            } else if (
                /(?:eslint-disable(?:-next-line|-line)?|oxlint-disable(?:-next-line|-line)?|@ts-expect-error)\b/.test(
                    line,
                ) &&
                !/--\s+\S/.test(line)
            ) {
                problems.push("unreasoned suppression");
            }
        }
    }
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
        "src/commands/command-catalog.ts",
        "src/commands/match-custom-command.ts",
        "src/plugin/companion-runtime.ts",
    ])
        assert.deepEqual(violations(file, 'import("src/commands/command-recipes")'), [recipes]);
    assert.deepEqual(
        violations(
            "src/settings/sections/render-command-editor.ts",
            'import {commandRecipes} from "../../commands/command-recipes"',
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

function runtimeDependencies(path: string, source: string): string[] {
    const from = canonical(path);
    const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
    const deps: string[] = [];
    const add = (specifier: ts.Expression) => {
        if (!ts.isStringLiteralLike(specifier)) return;
        const name = specifier.text.replace(/\\/g, "/");
        if (!name.startsWith(".")) return;
        deps.push(canonical(posix.join(posix.dirname(from), name)));
    };
    const isTypeOnlyClause = (clause: ts.ImportClause | undefined) => {
        if (!clause) return false;
        if (clause.isTypeOnly) return true;
        return (
            !clause.name &&
            !!clause.namedBindings &&
            ts.isNamedImports(clause.namedBindings) &&
            clause.namedBindings.elements.length > 0 &&
            clause.namedBindings.elements.every((el) => el.isTypeOnly)
        );
    };
    function visit(n: ts.Node) {
        if (ts.isImportDeclaration(n) && !isTypeOnlyClause(n.importClause)) add(n.moduleSpecifier);
        else if (
            ts.isExportDeclaration(n) &&
            n.moduleSpecifier &&
            !n.isTypeOnly &&
            !(
                n.exportClause &&
                ts.isNamedExports(n.exportClause) &&
                n.exportClause.elements.length > 0 &&
                n.exportClause.elements.every((el) => el.isTypeOnly)
            )
        )
            add(n.moduleSpecifier);
        else if (ts.isExternalModuleReference(n)) add(n.expression);
        else if (
            ts.isCallExpression(n) &&
            n.arguments.length &&
            (n.expression.kind === ts.SyntaxKind.ImportKeyword ||
                (ts.isIdentifier(n.expression) && n.expression.text === "require"))
        )
            add(n.arguments[0]);
        ts.forEachChild(n, visit);
    }
    visit(file);
    return deps;
}

function findCycles(graph: Map<string, Set<string>>): string[][] {
    const visited = new Set<string>();
    const onStack = new Set<string>();
    const stack: string[] = [];
    const cycles: string[][] = [];
    function dfs(node: string) {
        visited.add(node);
        onStack.add(node);
        stack.push(node);
        for (const next of [...(graph.get(node) ?? [])].sort()) {
            if (!visited.has(next)) dfs(next);
            else if (onStack.has(next)) cycles.push([...stack.slice(stack.indexOf(next)), next]);
        }
        stack.pop();
        onStack.delete(node);
    }
    for (const node of [...graph.keys()].sort()) if (!visited.has(node)) dfs(node);
    return cycles;
}

function runtimeCycles(files: { path: string; source: string }[]) {
    const fileGraph = new Map<string, Set<string>>();
    const domainGraph = new Map<string, Set<string>>();
    const domainOf = (canonicalPath: string) => canonicalPath.split("/")[1] ?? canonicalPath;
    for (const { path, source } of files) {
        const from = canonical(path);
        const fromDomain = domainOf(from);
        const fSet = fileGraph.get(from) ?? new Set<string>();
        const dSet = domainGraph.get(fromDomain) ?? new Set<string>();
        fileGraph.set(from, fSet);
        domainGraph.set(fromDomain, dSet);
        for (const to of runtimeDependencies(path, source)) {
            fSet.add(to);
            const toDomain = domainOf(to);
            if (toDomain !== fromDomain) dSet.add(toDomain);
        }
    }
    return { files: findCycles(fileGraph), domains: findCycles(domainGraph) };
}

function topLevelTranslations(path: string, source: string): number[] {
    const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
    const lines: number[] = [];
    function visit(n: ts.Node, inFunction: boolean) {
        const inside = inFunction || ts.isFunctionLike(n);
        if (
            !inside &&
            ts.isCallExpression(n) &&
            ts.isIdentifier(n.expression) &&
            n.expression.text === "tr"
        )
            lines.push(file.getLineAndCharacterOfPosition(n.getStart(file)).line + 1);
        ts.forEachChild(n, (child) => visit(child, inside));
    }
    visit(file, false);
    return lines;
}

test("source modules have no runtime cycles across files or top-level domains", () => {
    const files = readdirSync("src", { recursive: true, encoding: "utf8" })
        .filter((p) => p.endsWith(".ts"))
        .sort()
        .map((p) => {
            const path = posix.join("src", p);
            return { path, source: readFileSync(path, "utf8") };
        });
    assert.deepEqual(runtimeCycles(files), { files: [], domains: [] });
    assert.deepEqual(
        runtimeCycles([
            { path: "src/a/x.ts", source: 'import { y } from "../b/y"; export { y };' },
            { path: "src/b/y.ts", source: 'import { z } from "../a/z"; export { z };' },
            { path: "src/a/z.ts", source: "export const z = 1;" },
        ]).domains,
        [["a", "b", "a"]],
    );
    assert.deepEqual(
        runtimeCycles([
            { path: "src/a/x.ts", source: 'import { type Y } from "../b/y"; export type { Y };' },
            { path: "src/b/y.ts", source: 'import type { X } from "../a/x"; export type Y = X;' },
        ]),
        { files: [], domains: [] },
    );
});

test("tr() is never evaluated at module load time", () => {
    for (const p of readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) =>
        f.endsWith(".ts"),
    )) {
        const path = posix.join("src", p);
        assert.deepEqual(topLevelTranslations(path, readFileSync(path, "utf8")), [], path);
    }
    assert.deepEqual(
        topLevelTranslations("src/example.ts", 'const labels = { a: tr("中", "en") };'),
        [1],
    );
    assert.deepEqual(
        topLevelTranslations("src/example.ts", 'const labels = () => ({ a: tr("中", "en") });'),
        [],
    );
});

test("safe HTML owner, settings write entry and suppression comments are enforced", () => {
    for (const code of [
        'ctx.reply(x, { parse_mode: "HTML" })',
        'ctx.reply(x, { ["parse_mode"]: "HTML" })',
        'ctx.reply(x, { "parse_mode": `HTML` })',
    ])
        assert.ok(
            violations("src/telegram/commands/companion-actions.ts", code).includes(
                "raw parse_mode HTML",
            ),
            code,
        );
    assert.deepEqual(
        violations("src/telegram/delivery/send-safe-html.ts", 'const o = { parse_mode: "HTML" };'),
        [],
    );
    for (const code of [
        "plugin.saveSettings()",
        "plugin?.saveSettings?.()",
        'plugin["saveData"](x)',
    ])
        assert.ok(
            violations("src/settings/render-capture-options.ts", code).includes(
                "settings direct save",
            ),
            code,
        );
    assert.deepEqual(violations("src/settings/persist-plugin-settings.ts", "save(snapshot)"), []);
    for (const code of [
        "// @ts-ignore",
        "/* @ts-nocheck */",
        "// eslint-disable-next-line no-console",
        "// oxlint-disable-next-line",
        "// @ts-expect-error",
    ])
        assert.ok(violations("src/chat/example.ts", code).length, code);
    assert.deepEqual(
        violations("src/chat/example.ts", "// @ts-expect-error -- legacy SDK overload"),
        [],
    );
    assert.deepEqual(
        violations("src/chat/example.ts", 'const s = "// @ts-ignore in string literal";'),
        [],
    );
});

test("layered DAG enforces settings, dispatch, and channels boundaries", () => {
    assert.ok(
        violations(
            "src/settings/sections/render-command-editor.ts",
            'import { available } from "../../telegram/commands/command-menu"',
        ).some((p) => p.startsWith("settings->")),
    );
    assert.ok(
        violations(
            "src/settings/sections/render-command-editor.ts",
            'import { available } from "../../dispatch/command-availability"',
        ).some((p) => p.startsWith("settings->")),
    );
    assert.ok(
        violations(
            "src/dispatch/build-now-response.ts",
            'import type { Context } from "grammy"',
        ).some((p) => p.startsWith("dispatch->")),
    );
    assert.ok(
        violations(
            "src/dispatch/build-now-response.ts",
            'import { replySafeHtml } from "../telegram/delivery/send-safe-html"',
        ).some((p) => p.startsWith("dispatch->")),
    );
    assert.ok(
        violations(
            "src/channels/render-feishu-card.ts",
            'import { commandCatalog } from "../commands/command-catalog"',
        ).some((p) => p.startsWith("channels->")),
    );
    assert.deepEqual(
        violations(
            "src/channels/render-telegram-message.ts",
            'import { esc } from "../platform/telegram-html"',
        ),
        [],
    );
});
