import { test } from "node:test";
import assert from "node:assert/strict";
import { companionHost } from "../support/companion-host";

test("dispose cancels pending debounced writes and flushes runtime state without rewriting settings", (t) => {
    const { co, plugin } = companionHost(t);
    const canceled = t.mock.method(co.saveSoon, "cancel");
    const saveState = t.mock.method(plugin, "saveRuntimeState");
    const saveSettings = t.mock.method(plugin, "saveSettings");
    co.saveSoon();
    co.dispose();
    assert.equal(canceled.mock.callCount(), 1);
    assert.equal(saveState.mock.callCount(), 1);
    assert.equal(saveSettings.mock.callCount(), 0);
});
