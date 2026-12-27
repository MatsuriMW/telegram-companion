import assert from "node:assert/strict";
import { test } from "node:test";
import { companionHost } from "../support/companion-host";

test("each load registers the same commands and gives the host ownership of the clock", async (t) => {
    const { plugin } = companionHost(t);
    plugin.loadData = async () => null;
    const commands: string[] = [];
    const clocks: number[] = [];
    Object.assign(plugin, {
        addCommand: ({ id }: { id: string }) => commands.push(id),
        addSettingTab: () => {},
        registerInterval: (id: number) => clocks.push(id),
    });
    Object.assign(plugin.app, { workspace: { onLayoutReady: (cb: () => void) => cb() } });
    Object.assign(window, { setInterval: () => 42 });
    for (let load = 0; load < 2; load++) {
        await plugin.onload();
        assert.deepEqual(commands.splice(0), [
            "tg-inbox-getupdates",
            "tg-inbox-start",
            "tg-inbox-stop",
            "profile-create",
            "profile-update",
            "profile-digest",
        ]);
        assert.deepEqual(clocks.splice(0), [42]);
        assert.equal(plugin.settings.token, "");
        assert.equal(plugin.companion.cfg.chatIdleMin, 20);
        const voice = plugin.companion.voice;
        const id = voice.keepText("reply");
        assert.equal(voice.voiceText(id), "reply");
        plugin.onunload();
        assert.equal(voice.voiceText(id), undefined);
    }
});

test("late layout and sync events cannot restart an unloaded plugin", async (t) => {
    const { plugin } = companionHost(t);
    const start = t.mock.method(plugin, "initBot", async () => {});
    let layout!: () => void;
    const events = new Set<() => void>();
    const sync = {
        syncStatus: "syncing",
        on: (_: string, cb: () => void) => events.add(cb),
        off: (_: string, cb: () => void) => events.delete(cb),
    };
    Object.assign(plugin.app, {
        workspace: {
            onLayoutReady: (fn: () => void) => {
                layout = fn;
            },
        },
        internalPlugins: { plugins: { sync: { instance: sync } } },
    });
    Object.assign(plugin, { addCommand() {}, addSettingTab() {}, registerInterval() {} });
    Object.assign(window, { setInterval: () => 42 });
    await plugin.onload();
    plugin.onunload();
    layout();
    assert.equal(events.size, 0);
    await plugin.onload();
    layout();
    assert.equal(events.size, 1);
    plugin.onunload();
    assert.equal(events.size, 0);
    assert.equal(start.mock.callCount(), 0);
});

test("clearing the token on restart detaches the old bot", async (t) => {
    const { plugin, bot } = companionHost(t);
    const stop = t.mock.method(bot, "stop", async () => {});
    plugin.settings.token = "";
    await plugin.initBot();
    assert.equal(plugin.bot, null);
    assert.equal(stop.mock.callCount(), 1);
});

test("a voice button from a prior load cannot reveal a new reply", (t) => {
    const first = companionHost(t);
    const id = first.co.voice.keepText("old");
    first.co.dispose();
    const second = companionHost(t);
    second.co.voice.keepText("unrelated");
    assert.equal(second.co.voice.voiceText(id), undefined);
});

test("scheduled command changes cannot reach a new bot after restart", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const { plugin } = companionHost(t);
    plugin.syncMenuSoon();
    await plugin.initBot(false);
    const sync = t.mock.method(plugin.bot!, "syncMenu", () => {});
    t.mock.timers.tick(2000);
    assert.equal(sync.mock.callCount(), 0);
    plugin.syncMenuSoon();
    plugin.syncMenuSoon();
    t.mock.timers.tick(2000);
    assert.equal(sync.mock.callCount(), 1);
});

test("unloading or restarting cancels a retrying bot so old backoff state cannot leak", async (t) => {
    const { plugin } = companionHost(t);
    const stop = t.mock.method(plugin.bot!, "stop", async () => {});
    assert.equal(plugin.getPollingStatus()?.state, "idle");
    await plugin.initBot(false);
    assert.equal(stop.mock.callCount(), 1);
    assert.equal(plugin.getPollingStatus()?.state, "idle");
    await plugin.stopBot();
    assert.equal(plugin.getPollingStatus(), null);
});
