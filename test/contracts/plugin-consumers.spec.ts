import { test } from "node:test";
import assert from "node:assert/strict";
import { companionHost, profileAnswer } from "../support/companion-host";
test("notification and Dreaming consumers retain their plugin contracts", async (t) => {
    const { plugin, co } = companionHost(t);
    assert.equal(plugin.settings.owner_chat_id, 1);
    assert.equal(plugin.settings.token, "test");
    assert.equal(plugin.companion.cfg.profilePath, plugin.settings.companion.profilePath);
    let timeout;
    co.llmFull = async (_, seconds) => {
        timeout = seconds;
        return { backend: "cli", text: profileAnswer };
    };
    assert.equal(await plugin.companion.llm("summary", 37), profileAnswer);
    assert.equal(timeout, 37);
});
