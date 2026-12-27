import { companionHost } from "../support/companion-host";
import { CompanionRuntime } from "../../src/plugin/companion-runtime";
import { SETTINGS_SCHEMA_VERSION } from "../../src/settings/plugin-settings";
import { RUNTIME_STATE_SCHEMA_VERSION } from "../../src/settings/companion-runtime-state";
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
        assert.equal(plugin.settings.schemaVersion, SETTINGS_SCHEMA_VERSION);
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
    plugin.loadRuntimeStateData = async () => null;
    await plugin.loadSettings();
    const first = new CompanionRuntime(plugin);
    const commands = plugin.settings.custom_commands;
    first.cfg.quips[0].words = "edited";
    await plugin.loadSettings();
    const second = new CompanionRuntime(plugin);
    assert.notEqual(second.cfg.quips[0].words, "edited");
    assert.notEqual(second.state.chatMemory, first.state.chatMemory);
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

test("v1 runtime fields migrate to runtime-state.json before cleaning data.json", async (t) => {
    const { plugin, saved, savedState } = companionHost(t);
    plugin.loadRuntimeStateData = async () => null;
    await plugin.saveData({
        allow_users: ["1"],
        companion: {
            profilePath: "me.md",
            chatMemory: [{ at: 10, text: "remembered", mood: "chat" }],
            weeklySent: "2026-12-20",
            profileUpdatedAt: 42,
        },
    });
    await plugin.loadSettings();
    assert.equal(saved().schemaVersion, SETTINGS_SCHEMA_VERSION);
    assert.equal("chatMemory" in saved().companion, false);
    assert.equal("weeklySent" in saved().companion, false);
    assert.equal(saved().companion.profilePath, "me.md");
    assert.equal(savedState().schemaVersion, RUNTIME_STATE_SCHEMA_VERSION);
    assert.equal(savedState().chatMemory[0].text, "remembered");
    assert.equal(savedState().weeklyRefresh?.phase, "legacy");
    assert.equal(savedState().profileUpdatedAt, 42);
});

test("failed runtime state write during migration leaves legacy data.json untouched", async (t) => {
    const { plugin, saved } = companionHost(t);
    t.mock.method(console, "error", () => {});
    plugin.loadRuntimeStateData = async () => null;
    const legacy = {
        allow_users: ["1"],
        companion: {
            chatMemory: [{ at: 10, text: "keep-me", mood: "chat" }],
        },
    };
    await plugin.saveData(legacy);
    plugin.saveRuntimeStateData = async () => {
        throw Error("disk full");
    };
    await plugin.loadSettings();
    assert.deepEqual(saved(), legacy);
    assert.equal(plugin.runtimeState.chatMemory[0].text, "keep-me");
});

test("chat and profile refresh persist runtime state without rewriting data.json", async (t) => {
    const { co, plugin } = companionHost(t);
    const saveSettingsSpy = t.mock.method(plugin, "saveData");
    const saveStateSpy = t.mock.method(plugin, "saveRuntimeStateData");
    await co.chat.chatReply("hello");
    assert.equal((await co.profile.profileUpdate({ manual: true })).ok, true);
    assert.equal((await co.profile.digestChat({ force: true })).ok, false);
    assert.equal(saveSettingsSpy.mock.callCount(), 0);
    assert.ok(saveStateSpy.mock.callCount() > 0);
});

test("malformed runtime-state fields fall back to safe defaults and unavailable adapter blocks migration", async (t) => {
    const { plugin, saved } = companionHost(t);
    t.mock.method(console, "error", () => {});
    plugin.loadRuntimeStateData = async () =>
        JSON.parse(
            JSON.stringify({
                chat: [],
                chatMemory: null,
                said: "bad",
                sugs: 123,
                profileUpdatedAt: "bad",
                weeklyRefresh: [],
            }),
        );
    await plugin.loadSettings();
    assert.equal(plugin.runtimeState.chat, null);
    assert.deepEqual(plugin.runtimeState.chatMemory, []);
    assert.deepEqual(plugin.runtimeState.said, []);
    assert.equal(plugin.runtimeState.sugs, null);
    assert.equal(plugin.runtimeState.profileUpdatedAt, 0);
    assert.equal(plugin.runtimeState.weeklyRefresh, null);

    // Restore prototype saveRuntimeStateData with an adapter lacking write()
    const protoSave = (
        Object.getPrototypeOf(plugin) as {
            saveRuntimeStateData: typeof plugin.saveRuntimeStateData;
        }
    ).saveRuntimeStateData;
    plugin.saveRuntimeStateData = protoSave.bind(plugin);
    Object.assign(plugin.app.vault, { adapter: {} });
    const legacy = {
        allow_users: ["1"],
        companion: { chatMemory: [{ at: 1, text: "preserve-me", mood: "chat" }] },
    };
    await plugin.saveData(legacy);
    plugin.loadRuntimeStateData = async () => null;
    await plugin.loadSettings();
    assert.deepEqual(saved(), legacy);
});

test("top-level stt_command round-trips cleanly and invalid types fall back to empty string", async (t) => {
    const { plugin, saved } = companionHost(t);
    await plugin.saveData({ stt_command: "whisper-cli -f {in} -nt" });
    await plugin.loadSettings();
    assert.equal(plugin.settings.stt_command, "whisper-cli -f {in} -nt");
    await plugin.saveSettings();
    assert.equal(saved().stt_command, "whisper-cli -f {in} -nt");
    assert.equal("stt_command" in saved().companion, false);

    await plugin.saveData(JSON.parse('{"stt_command": 123}'));
    await plugin.loadSettings();
    assert.equal(plugin.settings.stt_command, "");
});
