import { test } from "node:test";
import assert from "node:assert/strict";
import { companionHost } from "../support/companion-host";
import { Companion } from "../../src/companion/companion";
test("partial legacy settings retain existing values through two loads", async (t) => {
    const { plugin } = companionHost(t);
    await plugin.saveData({
        owner_chat_id: 8,
        companion: { profilePath: "saved.md", weeklyUpdate: false },
    });
    for (let i = 0; i < 2; i++) {
        await plugin.loadSettings();
        const co = new Companion(plugin);
        assert.equal(co.cfg.profilePath, "saved.md");
        assert.equal(co.cfg.weeklyUpdate, false);
        assert.equal(co.cfg.chatIdleMin, 20);
        assert.equal(plugin.settings.first_message_saved, true);
        await plugin.saveSettings();
    }
});
