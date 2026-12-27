import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { planVerification, passingCount } from "../../scripts/verify-loop.mjs";

test("fast routes Windows and POSIX paths, unknown modules and shared fixtures fail closed", () => {
    for (const path of ["src/journal/journal-day.ts", "test\\journal\\journal-day.spec.ts"]) {
        const args = planVerification("fast", [path]).find((step) => step.id === "tests")!.args;
        for (const domain of ["journal", "architecture", "contracts"])
            assert.ok(args.includes("test/" + domain + "/**/*.spec.ts"));
        assert.ok(!args.includes("test/**/*.spec.ts"));
    }
    for (const path of [
        "src/new/work.ts",
        "test/support/host.ts",
        "package.json",
        "scripts/verify-loop.mjs",
    ]) {
        const steps = planVerification("fast", ["src/voice/speak.ts", path]);
        assert.ok(steps.find((step) => step.id === "tests")!.args.includes("test/**/*.spec.ts"));
    }
});

test("editing a guide or a command dependency reruns the executable recipes in fast", () => {
    for (const path of [
        "docs/getting-started.en.md",
        "docs\\getting-started.zh-CN.md",
        "specs/SPEC.md",
        "src/settings/render-command-editor.ts",
        "src/telegram/routing/execute-text-action.ts",
        "src/capture/save-message.ts",
        "src/chat/detect-mood.ts",
    ]) {
        const args = planVerification("fast", [path]).find((step) => step.id === "tests")!.args;
        assert.ok(args.includes("test/commands/**/*.spec.ts"), path);
    }
});

test("full requires two zones, zero warning lint, bundle, desktop on Mac, and a benchmark", () => {
    const steps = planVerification("full", ["README.md"], {}, true);
    assert.deepEqual(
        steps.map((s) => s.id),
        [
            "types",
            "lint",
            "obsidian",
            "tests",
            "timezone",
            "build",
            "bundle",
            "desktop",
            "bench-journal",
        ],
    );
    assert.deepEqual(
        steps.filter((s) => s.env.TZ).map((s) => s.env.TZ),
        ["UTC", "America/Los_Angeles"],
    );
    const bench = (opts: object) =>
        planVerification("fast", [], opts).some((s) => s.id === "bench-journal");
    assert.ok(bench({ bench: true }));
    assert.ok(!bench({ bench: true, "skip-bench": true }));
    for (const file of ["ci", "release", "nightly-fuzz"]) {
        const workflow = readFileSync(".github/workflows/" + file + ".yml", "utf8");
        assert.match(workflow, /run: pnpm verify:full\s*$/m);
        assert.doesNotMatch(workflow, /--skip-bench|continue-on-error:\s*true/);
    }
});

test("CLI emits a JSON plan and fails on invalid mode or unknown options", () => {
    const entry = "scripts/verify-loop.mjs";
    const options = { windowsHide: true, encoding: "utf8" } as const;
    const output = execFileSync(
        process.execPath,
        [entry, "--dry-run", "--json", "--worktree-only"],
        options,
    );
    const plan = JSON.parse(output);
    assert.equal(plan.mode, "fast");
    assert.equal(plan.diffBase, "HEAD");
    assert.ok(plan.steps.some((s: { id: string }) => s.id === "tests"));
    for (const args of [["--mode", "typo"], ["--unknown"]])
        assert.notEqual(
            spawnSync(process.execPath, [entry, ...args, "--dry-run"], options).status,
            0,
        );
});

test("incomplete, cancelled, skipped and zero-test reports cannot turn green", () => {
    const good = "# tests 4\n# pass 4\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n";
    assert.equal(passingCount(good), 4);
    assert.equal(passingCount(good.replace(/\n/g, "\r\n")), 4);
    for (const key of ["fail", "cancelled", "skipped", "todo"])
        assert.equal(passingCount(good.replace(key + " 0", key + " 1")), 0);
    for (const bad of [
        "",
        good.replace(/4/g, "0"),
        good.replace("pass 4", "pass 3"),
        good.replace("# pass 4", ""),
    ])
        assert.equal(passingCount(bad), 0);
});

test("private source, assessment and user guide changes always run both offline suites", () => {
    for (const path of [
        "src/recall/decision-search.ts",
        "src\\links\\read-public-source.ts",
        "src/commands/private-command.ts",
        "src/telegram/commands/private-queries.ts",
        "src/models/cited-summary.ts",
        "src/platform/read-vault-source.ts",
        "docs/private-tools.md",
        "specs/SPEC.md",
    ]) {
        const plan = planVerification("fast", [path]).find((x) => x.id === "tests")!;
        for (const domain of ["contracts", "recall", "links", "architecture"])
            assert.ok(plan.args.includes("test/" + domain + "/**/*.spec.ts"), path);
    }
});
