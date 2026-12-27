import assert from "node:assert/strict";
import { createRequire } from "node:module";
const load = createRequire(import.meta.url);
const { digestJournal } = load("../src/journal/journal-digest.ts");
const lines = Array.from({ length: 10000 }, (_, i) => "- TODO work " + i);
const note = [
    "---",
    "private: sample",
    "---",
    ...lines.flatMap((line) => [line, "---", "  - child", "~~~", "- TODO example", "~~~"]),
].join("\r\n");
const expected = lines.join("\n");
const samples = [];
for (let i = -3; i < 20; i++) {
    const start = performance.now();
    const output = digestJournal(note, lines.length);
    const ms = performance.now() - start;
    assert.equal(output, expected);
    if (i >= 0) samples.push(ms);
}
samples.sort((a, b) => a - b);
const percentile = (p) => Number(samples[Math.ceil(samples.length * p) - 1].toFixed(3));
const p95Ms = percentile(0.95);
const ok = p95Ms < 500;
process.stdout.write(
    JSON.stringify({
        ok,
        lines: lines.length,
        runs: samples.length,
        medianMs: percentile(0.5),
        p95Ms,
        iqrMs: Number((percentile(0.75) - percentile(0.25)).toFixed(3)),
    }),
);
if (!ok) process.exitCode = 1;
