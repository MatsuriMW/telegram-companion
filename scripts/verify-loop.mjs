import { execFileSync, spawnSync } from "node:child_process";
import {
    existsSync,
    realpathSync,
    mkdirSync,
    readdirSync,
    readFileSync,
    writeFileSync,
    unlinkSync,
    rmdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, posix } from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const print = (...values) => process.stdout.write(values.join(" ") + "\n");
const prefix = "telegram-companion-verify-";
const git = (...args) =>
    execFileSync("git", args, { cwd: root, encoding: "utf8", windowsHide: true }).trimEnd();

function changes(worktree) {
    const branch = git("branch", "--show-current") || "detached";
    const refs = git(
        "for-each-ref",
        "--format=%(refname)",
        "refs/heads/main",
        "refs/remotes/origin/main",
    ).split("\n");
    const base = worktree ? "" : refs.find((r) => r.includes("remotes/")) || refs[0];
    const diffBase =
        base && git("rev-parse", "--is-shallow-repository") !== "true"
            ? git("merge-base", "HEAD", base)
            : "HEAD";
    const head = git("rev-parse", "HEAD");
    const status = git("status", "--porcelain=v1", "--no-renames", "-z", "--untracked-files=all");
    const committed =
        diffBase === "HEAD" ? "" : git("diff", "--no-renames", "--name-only", "-z", diffBase, head);
    return { branch, head, dirty: !!status, diffBase, files: changedPaths(committed, status) };
}

// A staged edit and its unstaged reversal cancel in git diff HEAD. Porcelain keeps both states.
export function changedPaths(committed, status) {
    const files = new Set(committed.split("\0").filter(Boolean));
    for (const row of status.split("\0")) if (row) files.add(row.slice(3));
    return [...files].sort();
}

const preload = ["--require", "tsx/cjs", "--require", "./test/support/register-obsidian-host.cjs"];
const tests = (...patterns) => ["--test", "--test-reporter=tap", ...preload, ...patterns];
export function planVerification(mode, files, opts = {}, host = false) {
    if (!["fast", "full"].includes(mode)) throw Error("Expected --mode fast or full");
    const full = mode === "full";
    if (full && opts["skip-bench"]) throw Error("--skip-bench is only valid in fast mode");
    const steps = [];
    const add = (id, args, env = {}) => steps.push({ id, args, env });
    const domains = new Set(["architecture", "contracts"]);
    let all = full || !files.length;
    for (const file of files) {
        const path = posix.normalize(file.replaceAll("\\", "/"));
        if (
            path === "src/platform/telegram-html.ts" ||
            path === "src/platform/desktop-process-environment.ts"
        )
            all = true;
        if (path === "src/commands/trigger-words.ts") {
            for (const consumer of ["chat", "settings", "telegram"]) domains.add(consumer);
        }
        const dir = /^(?:src|test)\/([^/]+)\//.exec(path)?.[1];
        if (dir === "channels") {
            domains.add("commands");
            domains.add("dispatch");
            domains.add("telegram");
        }
        if (dir === "dispatch") {
            domains.add("commands");
            domains.add("telegram");
            domains.add("recall");
            domains.add("links");
        }
        if (dir === "integrations") {
            domains.add("dispatch");
            domains.add("telegram");
            domains.add("settings");
        }
        if (path === "src/platform/read-vault-source.ts" || dir === "recall")
            domains.add("settings");
        if (dir === "voice" || dir === "chat") domains.add("telegram");
        if (dir === "models") domains.add("settings");
        if (
            /^(?:docs\/getting-started\.|specs\/|README(?:\.|$))/.test(path) ||
            (dir && ["settings", "telegram", "capture", "chat", "journal"].includes(dir))
        )
            domains.add("commands");
        if (
            /^(?:docs\/|specs\/|README\.)/.test(path) ||
            (dir &&
                [
                    "telegram",
                    "journal",
                    "recall",
                    "links",
                    "settings",
                    "models",
                    "commands",
                    "platform",
                    "capture",
                ].includes(dir))
        ) {
            domains.add("recall");
            domains.add("links");
        }
        if (dir && existsSync(join(root, "test", dir)) && !["fixtures", "support"].includes(dir))
            domains.add(dir);
        else if (!/\.md$|^docs\//.test(path)) all = true;
    }
    add("types", ["node_modules/typescript/bin/tsc", "--noEmit"]);
    add("lint", ["node_modules/oxlint/bin/oxlint", "src", "scripts", "test", "--deny-warnings"]);
    if (full) add("obsidian", ["node_modules/eslint/bin/eslint.js", ".", "--max-warnings", "0"]);
    else {
        const changedSrcTs = files
            .map((f) => posix.normalize(f.replaceAll("\\", "/")))
            .filter((p) => /^src\/.*\.ts$/.test(p) && existsSync(join(root, p)));
        if (changedSrcTs.length > 0)
            add("obsidian", [
                "node_modules/eslint/bin/eslint.js",
                ...changedSrcTs,
                "--max-warnings",
                "0",
            ]);
    }
    add(
        "tests",
        tests(
            ...(all
                ? ["test/**/*.spec.ts"]
                : [...domains].map((d) => "test/" + d + "/**/*.spec.ts")),
        ),
        full ? { TZ: "UTC" } : {},
    );
    if (full) {
        add("timezone", tests("test/**/*.spec.ts"), { TZ: "America/Los_Angeles" });
        add("build", ["esbuild.config.mjs", "production"]);
        add("bundle", [
            "--require",
            "./test/support/register-obsidian-host.cjs",
            "scripts/check-plugin-bundle.mjs",
        ]);
        if (host) add("desktop", ["scripts/verify-obsidian.mjs"]);
    }
    if ((full || opts.bench) && !opts["skip-bench"])
        add("bench-journal", [...preload, "scripts/bench-journal.mjs"]);
    return steps;
}

export function passingCount(tap) {
    const metric = (key) => {
        const rows = [...tap.matchAll(new RegExp("^# " + key + " (\\d+)$", "gm"))];
        return rows.length === 1 ? Number(rows[0][1]) : NaN;
    };
    const tests = metric("tests");
    return tests > 0 &&
        metric("pass") === tests &&
        ["fail", "cancelled", "skipped", "todo"].every((k) => metric(k) === 0)
        ? tests
        : 0;
}

function prune() {
    const dirs = readdirSync(tmpdir(), { withFileTypes: true })
        .filter((e) => e.isDirectory() && /^telegram-companion-verify-\d+-\d+$/.test(e.name))
        .map((e) => e.name)
        .sort()
        .reverse();
    for (const name of dirs.slice(10)) {
        const dir = join(tmpdir(), name);
        try {
            if (readdirSync(dir).join() !== "summary.json") continue;
            const path = join(dir, "summary.json");
            if (JSON.parse(readFileSync(path, "utf8")).summaryPath !== path) continue;
            unlinkSync(path);
            rmdirSync(dir);
        } catch {
            /* A concurrent run can prune the same report. */
        }
    }
}

function main() {
    const { values: o } = parseArgs({
        options: {
            mode: { type: "string", default: "fast" },
            json: { type: "boolean" },
            "dry-run": { type: "boolean" },
            "worktree-only": { type: "boolean" },
            bench: { type: "boolean" },
            "skip-bench": { type: "boolean" },
        },
    });
    const mode = o.mode;
    const { files, ...checkout } = changes(o["worktree-only"]);
    const desktop = process.platform === "darwin" || !!process.env.OBSIDIAN_EXECUTABLE;
    const plan = planVerification(mode, files, o, desktop);
    if (o["dry-run"]) {
        print(
            o.json
                ? JSON.stringify({ mode, ...checkout, files, steps: plan })
                : plan.map((s) => s.id).join("\n"),
        );
        return;
    }
    const start = Date.now();
    const dir = join(tmpdir(), prefix + start + "-" + process.pid);
    mkdirSync(dir, { mode: 0o700 });
    const summaryPath = join(dir, "summary.json");
    const metrics = { fuzzSeed: Number(process.env.FUZZ_SEED ?? 20261227) };
    const steps = [];
    for (const { id, args, env } of plan) {
        const before = Date.now();
        const result = spawnSync(process.execPath, args, {
            cwd: root,
            encoding: "utf8",
            windowsHide: true,
            env: { ...process.env, ...env },
            maxBuffer: 16 * 1024 * 1024,
            timeout: 180000,
        });
        let ok = result.status === 0;
        const output = result.stdout || "";
        if (id === "tests" || id === "timezone") {
            const count = passingCount(output);
            metrics[id] = count;
            ok &&= count > 0;
            if (id === "timezone") ok &&= count === metrics.tests;
        }
        if (id === "desktop" && ok) {
            try {
                metrics.desktop = JSON.parse(output);
                ok =
                    metrics.desktop.ok === true &&
                    metrics.desktop.controls > 0 &&
                    metrics.desktop.commandRecipes === 3 &&
                    metrics.desktop.privateCommands === 4;
            } catch {
                ok = false;
            }
        }
        if (id === "bench-journal" && ok) {
            try {
                metrics.bench = JSON.parse(output);
                ok = metrics.bench.ok === true && metrics.bench.p95Ms > 0;
            } catch {
                ok = false;
            }
        }
        steps.push({ id, ok, durationMs: Date.now() - before });
        if (!o.json) print(ok ? "PASS" : "FAIL", id, Date.now() - before + "ms");
        if (!ok) {
            console.error(output, result.stderr || "", result.error?.message || "");
            break;
        }
    }
    metrics.totalDurationMs = Date.now() - start;
    const ok = steps.length === plan.length && steps.every((s) => s.ok);
    const summary = { ok, mode, ...checkout, steps, metrics, summaryPath };
    writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + "\n");
    prune();
    if (o.json) print(JSON.stringify(summary));
    else {
        print("Metrics:", JSON.stringify(metrics));
        print("Summary:", summaryPath);
    }
    if (!ok) process.exitCode = 1;
}
if (
    process.argv[1] &&
    realpathSync.native(process.argv[1]) === realpathSync.native(fileURLToPath(import.meta.url))
)
    main();
