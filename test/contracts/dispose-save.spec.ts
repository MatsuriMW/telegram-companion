import { test } from "node:test";
import assert from "node:assert/strict";
import { companionHost } from "../support/companion-host";

test("dispose cancels pending debounced writes and starts the final save", (t) => {
    const { co, plugin } = companionHost(t);
    const canceled = t.mock.method(co.saveSoon, "cancel");
    const save = t.mock.method(plugin, "saveSettings");
    co.saveSoon();
    co.dispose();
    assert.equal(canceled.mock.callCount(), 1);
    assert.equal(save.mock.callCount(), 1);
});
