import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { changedPaths, planVerification, passingCount } from "../../scripts/verify-loop.mjs";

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

test("shared triggers exercise each consumer even with normalized Windows paths", () => {
    for (const path of [
        "src/commands/trigger-words.ts",
        ".\\src\\commands\\trigger-words.ts",
        "src/chat/../commands/trigger-words.ts",
    ]) {
        const plan = planVerification("fast", [path]).find((s) => s.id === "tests")!;
        for (const domain of ["chat", "commands", "telegram", "settings"]) {
            assert.ok(
                plan.args.includes("test/" + domain + "/**/*.spec.ts"),
                path + " -> " + domain,
            );
        }
    }
});

test("a partial benchmark run and repeated TAP summaries cannot count as full evidence", () => {
    const ok = "# tests 1\n# pass 1\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n";
    assert.equal(passingCount(ok + ok.replace("fail 0", "fail 1")), 0);
    assert.throws(() => planVerification("full", [], { "skip-bench": true }), /skip-bench/);
});

test("stacked PRs receive CI and verification covers scripts and tests outside the git hooks", () => {
    const { parse } = require("yaml") as typeof import("yaml");
    const ci = parse(readFileSync(".github/workflows/ci.yml", "utf8"));
    assert.ok("pull_request" in ci.on);
    assert.equal(ci.on.pull_request?.branches, undefined);
    assert.equal(ci.on.pull_request?.["branches-ignore"], undefined);
    const lint = planVerification("fast", []).find((s) => s.id === "lint")!;
    for (const folder of ["src", "test", "scripts"]) assert.ok(lint.args.includes(folder), folder);
});

test("verification launched from another directory identifies the exact checkout", () => {
    const { resolve } = require("node:path") as typeof import("node:path");
    const head = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
    const output = execFileSync(
        process.execPath,
        [resolve("scripts/verify-loop.mjs"), "--dry-run", "--json", "--worktree-only"],
        { cwd: resolve("test"), encoding: "utf8" },
    );
    const plan = JSON.parse(output);
    assert.equal(plan.head, head);
    assert.equal(plan.dirty, plan.files.length > 0);
});

test("NUL-delimited Git status keeps staged reversals, deletions and literal filenames", () => {
    const committed = "src/old.ts\0src/shared.ts\0";
    const status =
        "MM src/commands/trigger-words.ts\0 D src/old.ts\0?? docs/中文 #1 [示例].md\0A   leading space.ts\0 M src/shared.ts\0";
    assert.deepEqual(changedPaths(committed, status), [
        " leading space.ts",
        "docs/中文 #1 [示例].md",
        "src/commands/trigger-words.ts",
        "src/old.ts",
        "src/shared.ts",
    ]);
    assert.deepEqual(changedPaths("", ""), []);
});

test("shared telegram HTML and desktop process helpers run the full test suite", () => {
    for (const path of [
        "src/platform/telegram-html.ts",
        ".\\src\\platform\\telegram-html.ts",
        "src/platform/desktop-process-environment.ts",
        ".\\src\\platform\\desktop-process-environment.ts",
    ]) {
        const plan = planVerification("fast", [path]).find((s) => s.id === "tests")!;
        assert.ok(plan.args.includes("test/**/*.spec.ts"), path);
    }
});

test("fast mode runs scoped obsidian ESLint on changed src/*.ts files and routes cross-domain consumers", () => {
    const withSrc = planVerification("fast", ["src/voice/run-transcribe-command.ts"]);
    const eslintStep = withSrc.find((s) => s.id === "obsidian");
    assert.ok(eslintStep);
    assert.deepEqual(eslintStep.args, [
        "node_modules/eslint/bin/eslint.js",
        "src/voice/run-transcribe-command.ts",
        "--max-warnings",
        "0",
    ]);
    assert.ok(withSrc.find((s) => s.id === "tests")!.args.includes("test/telegram/**/*.spec.ts"));

    const docsOnly = planVerification("fast", ["README.md", "src/deleted-nonexistent.ts"]);
    assert.equal(
        docsOnly.some((s) => s.id === "obsidian"),
        false,
    );

    for (const [file, domain] of [
        ["src/chat/chat-session.ts", "telegram"],
        ["src/recall/authorized-snapshot.ts", "settings"],
        ["src/platform/read-vault-source.ts", "settings"],
        ["src/models/diagnose-model-error.ts", "settings"],
        ["src/channels/render-feishu-card.ts", "dispatch"],
        ["src/channels/render-feishu-card.ts", "telegram"],
        ["src/dispatch/build-now-response.ts", "commands"],
        ["src/dispatch/build-now-response.ts", "telegram"],
        ["src/integrations/agent-deck/agent-deck-plugin.ts", "dispatch"],
        ["src/integrations/agent-deck/agent-deck-plugin.ts", "settings"],
    ]) {
        const tests = planVerification("fast", [file]).find((s) => s.id === "tests")!;
        assert.ok(tests.args.includes("test/" + domain + "/**/*.spec.ts"), file + " -> " + domain);
    }
});
