import assert from "node:assert/strict";
import { createRequire } from "node:module";
const load = createRequire(import.meta.url);
const { Plugin } = load("obsidian");
const Companion = load("../main.js").default;
assert.ok(Companion.prototype instanceof Plugin);
for (const name of ["onload", "onunload", "saveSettings", "initBot"])
    assert.equal(typeof Companion.prototype[name], "function");
