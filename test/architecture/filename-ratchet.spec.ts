import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

export const SRC_DOMAIN_HINTS = Object.freeze([
    "src/capture/",
    "src/channels/",
    "src/chat/",
    "src/commands/",
    "src/dispatch/",
    "src/integrations/",
    "src/journal/",
    "src/links/",
    "src/localization/",
    "src/models/",
    "src/platform/",
    "src/plugin/",
    "src/profile/",
    "src/recall/",
    "src/settings/",
    "src/telegram/",
    "src/voice/",
]);

export const LEGACY_GENERIC_FILES = new Set<string>();
export const LEGACY_HIGH_EXPORT_FILES = new Set<string>();

const GENERIC_DUMP_BASENAME_RE =
    /^(?:utils?|helpers?|common|shared|misc|temp|tmp|tools?|lib|base)\.(?:[cm]?js|tsx?)$/i;
const GENERIC_ROLE_BASENAME_RE = /^(?:service|manager|controller|handler)\.(?:[cm]?js|tsx?)$/i;
const EXPORT_CAP_SKIP_BASENAME_RE =
    /^(?:index|i18n|constants|types)\.(?:[cm]?js|tsx?)$|-contract\.(?:[cm]?js|tsx?)$/i;

function normalizeRelPosix(rel: string): string {
    return path.posix.normalize(String(rel || "").replace(/\\/g, "/")).replace(/^(?:\.\/|\/)+/, "");
}

function isExportModifier(stmt: ts.Statement): boolean {
    if (!ts.canHaveModifiers(stmt)) return false;
    return (ts.getModifiers(stmt) ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
}

function countTopLevelExportedFunctions(filePath: string, code: string): number {
    const sf = ts.createSourceFile(filePath, code, ts.ScriptTarget.Latest, true);
    const topFns = new Set<string>();
    for (const stmt of sf.statements) {
        if (ts.isFunctionDeclaration(stmt) && stmt.name) {
            topFns.add(stmt.name.text);
        } else if (ts.isVariableStatement(stmt)) {
            for (const decl of stmt.declarationList.declarations) {
                if (
                    ts.isIdentifier(decl.name) &&
                    decl.initializer &&
                    (ts.isArrowFunction(decl.initializer) ||
                        ts.isFunctionExpression(decl.initializer))
                ) {
                    topFns.add(decl.name.text);
                }
            }
        }
    }

    const exported = new Set<string>();
    for (const stmt of sf.statements) {
        if (isExportModifier(stmt)) {
            if (ts.isFunctionDeclaration(stmt) && stmt.name) {
                exported.add(stmt.name.text);
            } else if (ts.isVariableStatement(stmt)) {
                for (const decl of stmt.declarationList.declarations) {
                    if (
                        ts.isIdentifier(decl.name) &&
                        decl.initializer &&
                        (ts.isArrowFunction(decl.initializer) ||
                            ts.isFunctionExpression(decl.initializer))
                    ) {
                        exported.add(decl.name.text);
                    }
                }
            }
        } else if (
            ts.isExportDeclaration(stmt) &&
            !stmt.moduleSpecifier &&
            !stmt.isTypeOnly &&
            stmt.exportClause &&
            ts.isNamedExports(stmt.exportClause)
        ) {
            for (const elem of stmt.exportClause.elements) {
                if (elem.isTypeOnly) continue;
                const localName = (elem.propertyName ?? elem.name).text;
                if (topFns.has(localName)) exported.add(elem.name.text);
            }
        }
    }
    return exported.size;
}

export function checkGenericFilenameRatchet(
    filesByRel: Record<string, string>,
    legacySet: ReadonlySet<string> = LEGACY_GENERIC_FILES,
    hints: readonly string[] = SRC_DOMAIN_HINTS,
): string[] {
    const errors: string[] = [];
    const hintText = hints.join(", ");
    const normalizedFiles = new Set<string>();
    for (const rawRel of Object.keys(filesByRel)) {
        const rel = normalizeRelPosix(rawRel);
        if (rel && rel !== ".") normalizedFiles.add(rel);
    }
    const normalizedLegacy = new Set<string>();
    for (const rawLegacy of legacySet) {
        const rel = normalizeRelPosix(rawLegacy);
        if (rel && rel !== ".") normalizedLegacy.add(rel);
    }

    for (const rel of [...normalizedFiles].sort()) {
        const base = path.posix.basename(rel);
        const depth = rel.split("/").length - 1;
        const isTier1 = GENERIC_DUMP_BASENAME_RE.test(base);
        const isTier2 = !isTier1 && depth <= 1 && GENERIC_ROLE_BASENAME_RE.test(base);
        if (!isTier1 && !isTier2) continue;
        if (normalizedLegacy.has(rel)) continue;
        if (isTier1) {
            errors.push(
                `Generic filename ratchet violation: src/${rel} uses a catch-all generic basename; give it a domain-prefixed name under (${hintText}).`,
            );
        } else {
            errors.push(
                `Generic filename ratchet violation: src/${rel} uses a bare role name at depth ${depth} (<= 1); move it under a domain subdir (depth >= 2) or add a domain prefix (${hintText}).`,
            );
        }
    }

    for (const rel of [...normalizedLegacy].sort()) {
        if (!normalizedFiles.has(rel)) {
            errors.push(
                `Stale LEGACY_GENERIC_FILES entry: src/${rel} no longer exists; remove it to tighten the ratchet.`,
            );
            continue;
        }
        const base = path.posix.basename(rel);
        const depth = rel.split("/").length - 1;
        const stillFlagged =
            GENERIC_DUMP_BASENAME_RE.test(base) ||
            (depth <= 1 && GENERIC_ROLE_BASENAME_RE.test(base));
        if (!stillFlagged) {
            errors.push(
                `Stale LEGACY_GENERIC_FILES entry: src/${rel} no longer violates the generic filename ratchet; remove it to tighten the ratchet.`,
            );
        }
    }
    return errors;
}

export function checkExportedFunctionCap(
    filesByRel: Record<string, string>,
    {
        maxExports = 20,
        legacySet = LEGACY_HIGH_EXPORT_FILES,
        hints = SRC_DOMAIN_HINTS,
    }: {
        maxExports?: number;
        legacySet?: ReadonlySet<string>;
        hints?: readonly string[];
    } = {},
): string[] {
    const errors: string[] = [];
    const hintText = hints.join(", ");
    const normalizedFiles = new Map<string, string>();
    for (const [rawRel, code] of Object.entries(filesByRel)) {
        const rel = normalizeRelPosix(rawRel);
        if (rel && rel !== ".") normalizedFiles.set(rel, code);
    }
    const normalizedLegacy = new Set<string>();
    for (const rawLegacy of legacySet) {
        const rel = normalizeRelPosix(rawLegacy);
        if (rel && rel !== ".") normalizedLegacy.add(rel);
    }

    for (const rel of [...normalizedFiles.keys()].sort()) {
        const base = path.posix.basename(rel);
        if (EXPORT_CAP_SKIP_BASENAME_RE.test(base) || /(?:^|\/)localization\//.test(rel)) continue;
        const count = countTopLevelExportedFunctions(rel, normalizedFiles.get(rel) ?? "");
        if (count > maxExports && !normalizedLegacy.has(rel)) {
            errors.push(
                `Exported function cap violation: src/${rel} exports ${count} top-level functions (limit ${maxExports}); split cohesive modules under (${hintText}).`,
            );
        }
    }

    for (const rel of [...normalizedLegacy].sort()) {
        if (!normalizedFiles.has(rel)) {
            errors.push(
                `Stale LEGACY_HIGH_EXPORT_FILES entry: src/${rel} no longer exists; remove it to tighten the ratchet.`,
            );
            continue;
        }
        const base = path.posix.basename(rel);
        if (EXPORT_CAP_SKIP_BASENAME_RE.test(base) || /(?:^|\/)localization\//.test(rel)) {
            errors.push(
                `Stale LEGACY_HIGH_EXPORT_FILES entry: src/${rel} is exempt from the exported-function cap; remove it to tighten the ratchet.`,
            );
            continue;
        }
        const count = countTopLevelExportedFunctions(rel, normalizedFiles.get(rel) ?? "");
        if (count <= maxExports) {
            errors.push(
                `Stale LEGACY_HIGH_EXPORT_FILES entry: src/${rel} now exports ${count} <= ${maxExports} functions; remove it to tighten the ratchet.`,
            );
        }
    }
    return errors;
}

function loadRealSrcFiles(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const entry of readdirSync("src", { recursive: true, withFileTypes: true })) {
        if (!entry.isFile()) continue;
        if (!/\.(?:[cm]?js|tsx?)$/.test(entry.name)) continue;
        const full = path.join(entry.parentPath, entry.name);
        const rel = path.relative("src", full).replace(/\\/g, "/");
        out[rel] = readFileSync(full, "utf8");
    }
    return out;
}

test("real src/ satisfies generic filename and exported-function cap ratchets and hints exist on disk", () => {
    for (const dir of SRC_DOMAIN_HINTS) {
        assert.equal(existsSync(dir), true, `SRC_DOMAIN_HINTS entry missing on disk: ${dir}`);
    }
    const actualTopDirs = readdirSync("src", { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => `src/${entry.name}/`)
        .sort();
    assert.deepEqual([...SRC_DOMAIN_HINTS].sort(), actualTopDirs, "SRC_DOMAIN_HINTS must match src/ top-level dirs");
    const srcFiles = loadRealSrcFiles();
    assert.deepEqual(checkGenericFilenameRatchet(srcFiles), []);
    assert.deepEqual(checkExportedFunctionCap(srcFiles), []);
});

test("checkGenericFilenameRatchet catches generic basenames, bypass variants, and stale ratchets", () => {
    const errs = checkGenericFilenameRatchet({
        "platform/utils.ts": "",
        "chat/common.mjs": "",
        "chat/service.ts": "",
        "./chat/service.ts": "",
        "chat//service.ts": "",
        "chat/sub/manager.ts": "",
        "platform/date-helpers.ts": "",
    });
    assert.ok(errs.some((e) => e.includes("src/platform/utils.ts")));
    assert.ok(errs.some((e) => e.includes("src/chat/common.mjs")));
    assert.ok(errs.some((e) => e.includes("src/chat/service.ts")));
    assert.equal(
        errs.filter((e) => e.includes("src/chat/service.ts")).length,
        1,
        "bypass variants normalize to one canonical entry",
    );
    assert.equal(errs.some((e) => e.includes("src/chat/sub/manager.ts")), false);
    assert.equal(errs.some((e) => e.includes("src/platform/date-helpers.ts")), false);
    assert.ok(errs.every((e) => SRC_DOMAIN_HINTS.every((dir) => e.includes(dir))));

    const bypassOnly = checkGenericFilenameRatchet({
        "./chat/service.ts": "",
        "chat//controller.ts": "",
        "chat\\./handler.js": "",
    });
    assert.equal(bypassOnly.length, 3);

    const staleErrs = checkGenericFilenameRatchet(
        { "chat/sub/service.ts": "" },
        new Set(["chat/ghost-utils.ts", "chat/sub/service.ts"]),
    );
    assert.equal(staleErrs.length, 2);
    assert.ok(staleErrs.every((e) => e.includes("Stale LEGACY_GENERIC_FILES")));
});

test("checkExportedFunctionCap counts TS exported functions, skips exempt modules, and flags stale ratchets", () => {
    const makeTs = (n: number) =>
        Array.from({ length: n }, (_, i) => `export function fn${i}(): number { return ${i}; }`).join(
            "\n",
        );
    const makeMixed = (n: number) =>
        [
            ...Array.from({ length: n - 2 }, (_, i) => `export const a${i} = () => ${i};`),
            "const localFn = () => 1;",
            "function declFn() { return 2; }",
            "export const CONST_VAL = 99;",
            "export { localFn, declFn };",
        ].join("\n");

    const errs = checkExportedFunctionCap(
        {
            "chat/over.ts": makeTs(21),
            "chat/mixed-over.ts": makeMixed(21),
            "chat/at-cap.ts": makeTs(20),
            "chat/index.ts": makeTs(25),
            "localization/messages.ts": makeTs(25),
            "chat/constants.ts": makeTs(25),
            "chat/types.ts": makeTs(25),
            "channels/channel-contract.ts": makeTs(25),
        },
        {
            maxExports: 20,
            legacySet: new Set(["chat/at-cap.ts", "chat/gone.ts", "chat/index.ts"]),
        },
    );
    assert.equal(errs.length, 5, JSON.stringify(errs));
    assert.ok(errs.some((e) => e.includes("src/chat/over.ts") && e.includes("21")));
    assert.ok(errs.some((e) => e.includes("src/chat/mixed-over.ts") && e.includes("21")));
    assert.ok(errs.some((e) => e.includes("Stale LEGACY_HIGH_EXPORT_FILES") && e.includes("chat/at-cap.ts")));
    assert.ok(errs.some((e) => e.includes("Stale LEGACY_HIGH_EXPORT_FILES") && e.includes("chat/gone.ts")));
    assert.ok(errs.some((e) => e.includes("Stale LEGACY_HIGH_EXPORT_FILES") && e.includes("chat/index.ts")));
});
