import { companionHost } from "../support/companion-host";
import { CompanionRuntime } from "../../src/plugin/companion-runtime";
import { test } from "node:test";
import assert from "node:assert/strict";

test("partial legacy settings retain existing values through two loads", async (t) => {
    const { plugin } = companionHost(t);
    await plugin.saveData({
        owner_chat_id: 8,
        companion: { profilePath: "saved.md", weeklyUpdate: false },
    });
    for (let i = 0; i < 2; i++) {
        await plugin.loadSettings();
        const co = new CompanionRuntime(plugin);
        assert.equal(co.cfg.profilePath, "saved.md");
        assert.equal(co.cfg.weeklyUpdate, false);
        assert.equal(co.cfg.chatIdleMin, 20);
        assert.equal(plugin.settings.first_message_saved, true);
        await plugin.saveSettings();
    }
});

test("fresh installations never share editable command, memory or catchphrase defaults", async (t) => {
    const { plugin } = companionHost(t);
    plugin.loadData = async () => null;
    await plugin.loadSettings();
    const first = new CompanionRuntime(plugin);
    const commands = plugin.settings.custom_commands;
    first.cfg.quips[0].words = "edited";
    await plugin.loadSettings();
    const second = new CompanionRuntime(plugin);
    assert.notEqual(second.cfg.quips[0].words, "edited");
    assert.notEqual(second.cfg.chatMemory, first.cfg.chatMemory);
    assert.notEqual(plugin.settings.custom_commands, commands);
});

test("cleared allowlist and removed inbox fields stay cleared after reloading", async (t) => {
    const { plugin, saved } = companionHost(t);
    await plugin.saveData({
        marker: "retired",
        owner_chat_id: 4,
        allow_users: [],
        companion: { chatIdleMin: 13 },
    });
    await plugin.loadSettings();
    assert.equal(plugin.settings.owner_chat_id, undefined);
    assert.equal(plugin.settings.companion.enabled, true);
    await plugin.saveSettings();
    assert.ok(!("marker" in saved()));
    assert.equal(saved().companion.chatIdleMin, 13);
});
