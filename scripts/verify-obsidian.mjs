import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import verifyDesktop from "../test/support/desktop-obsidian-host.cjs";
import assert from "node:assert/strict";

const root = fileURLToPath(new URL("../", import.meta.url));
const code = `(${verifyDesktop.toString()})(${JSON.stringify(root)})`;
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
