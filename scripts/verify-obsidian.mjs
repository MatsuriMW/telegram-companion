import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const probe = readFileSync(
    new URL("../test/support/desktop-obsidian-host.cjs", import.meta.url),
    "utf8",
);
const code = `(${probe.trim().replace(/;$/, "")})(${JSON.stringify(process.cwd())})`;
const out = execFileSync(process.env.OBSIDIAN_EXECUTABLE || "obsidian", ["eval", "code=" + code], {
    encoding: "utf8",
    timeout: 45000,
    windowsHide: true,
});
const line = out.split(/\r?\n/).find((l) => l.includes("COMPANION_QA="));
assert.ok(line, out.slice(-600));
const report = JSON.parse(line.split("COMPANION_QA=").pop());
assert.equal(report.ok, true, report.error);
process.stdout.write(JSON.stringify(report) + "\n");
