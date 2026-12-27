import assert from "node:assert/strict";
import { type TestContext, test } from "node:test";
import { profileAnswer, deferred, companionHost } from "../support/companion-host";
import { CompanionRuntime } from "../../src/plugin/companion-runtime";

function sunday(t: TestContext) {
    t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: new Date(2026, 11, 20, 22, 30) });
    const h = companionHost(t);
    h.co.state.chatMemory = [{ at: 1, text: "original", mood: "chat" }];
    return h;
}
test("one applied weekly result survives delivery failure, debounce and reload", async (t) => {
    const h = sunday(t);
    const { co, plugin } = h;
    const started = deferred<void>(),
        response = deferred<string>();
    let calls = 0,
        sends = 0;
    co.llm = async () => {
        calls++;
        started.resolve();
        return response.promise;
    };
    co.send = async () => {
        sends++;
        return false;
    };
    const job = co.tick();
    await started.promise;
    t.mock.timers.tick(60000);
    await co.tick();
    co.state.chatMemory.push({ at: 2, text: "new", mood: "chat" });
    co.saveSoon();
    response.resolve(profileAnswer);
    await job;
    t.mock.timers.tick(2500);
    await plugin.saveRuntimeState();
    assert.deepEqual(
        co.state.chatMemory.map((x) => x.text),
        ["new"],
    );
    assert.equal(h.writes.length, 1);
    await plugin.loadSettings();
    const again = new CompanionRuntime(plugin);
    again.send = async () => {
        sends++;
        return true;
    };
    again.llm = co.llm;
    await again.tick();
    const id = again.state.weeklyRefresh?.id;
    assert.ok(id);
    assert.equal(again.state.weeklyRefresh?.delivery, "failed");
    assert.equal((await again.profile.resendProfile("obsolete")).ok, false);
    assert.equal((await again.profile.resendProfile(id)).ok, true);
    assert.equal((await again.profile.resendProfile(id)).ok, false);
    await plugin.loadSettings();
    assert.equal(plugin.runtimeState.weeklyRefresh?.delivery, "sent");
    assert.equal(calls, 1);
    assert.equal(sends, 2);
    assert.equal(h.writes.length, 1);
});

test("a temporary failure gets only one delayed retry in the Sunday window", async (t) => {
    const { co, writes } = sunday(t);
    let attempts = 0;
    co.llm = async () => {
        attempts++;
        throw Error("Model API 503: internal details");
    };
    await co.tick();
    assert.equal(co.state.weeklyRefresh?.failure, "temporary");
    assert.doesNotMatch(JSON.stringify(co.state.weeklyRefresh), /internal details/);
    for (const [ms, expected] of [
        [599999, 1],
        [1, 2],
        [600000, 2],
    ]) {
        t.mock.timers.tick(ms);
        await co.tick();
        assert.equal(attempts, expected);
    }
    assert.equal(writes.length, 0);
    assert.equal(co.state.chatMemory.length, 1);
});
test("a late failure cannot retry after midnight", async (t) => {
    const { co } = sunday(t);
    t.mock.timers.tick(85 * 60000);
    let n = 0;
    co.llm = async () => {
        n++;
        throw Error("timeout");
    };
    await co.tick();
    t.mock.timers.tick(600000);
    await co.tick();
    assert.equal(n, 1);
});
test("bad output, missing files and credentials are not automatically retried", async (t) => {
    const { co, writes } = sunday(t);
    let n = 0;
    co.llm = async () => {
        n++;
        return "invalid";
    };
    await co.tick();
    assert.equal(co.state.weeklyRefresh?.failure, "format");
    t.mock.timers.tick(610000);
    await co.tick();
    assert.equal(n, 1);
    co.llm = async () => {
        throw Error("credentials unavailable");
    };
    await co.profile.profileUpdate({ manual: true });
    assert.equal(co.state.weeklyRefresh?.failure, "model");
    co.cfg.profilePath = "missing.md";
    await co.profile.profileUpdate({ manual: true });
    assert.equal(co.state.weeklyRefresh?.failure, "missing");
    assert.equal(writes.length, 0);
    assert.equal(co.state.chatMemory.length, 1);
});
test("legacy schedule markers mean unknown, not a confirmed success", async (t) => {
    const { plugin } = sunday(t);
    plugin.loadRuntimeStateData = async () => null;
    Object.assign(plugin.settings.companion, { weeklySent: "2026-12-20" });
    await plugin.saveSettings();
    await plugin.loadSettings();
    const co = new CompanionRuntime(plugin);
    await co.tick();
    assert.equal(co.state.weeklyRefresh?.phase, "legacy");
    assert.equal(co.state.profileUpdatedAt, 0);
    assert.equal("weeklySent" in co.cfg, false);
    assert.equal("weeklySent" in co.state, false);
});
test("manual update in the window satisfies the schedule without submitting disabled chat", async (t) => {
    const { co, prompts } = sunday(t);
    co.cfg.useChat = false;
    await co.profile.profileUpdate({ manual: true });
    await co.tick();
    assert.equal(prompts.length, 1);
    assert.doesNotMatch(prompts[0], /original/);
    assert.equal(co.state.chatMemory.length, 0);
});
test("failure persisting the start prevents any model execution", async (t) => {
    const { co, plugin, prompts, writes } = sunday(t);
    plugin.saveRuntimeStateData = async () => {
        throw Error("disk");
    };
    await co.tick();
    assert.equal(co.state.weeklyRefresh?.failure, "storage");
    assert.deepEqual(prompts, []);
    assert.deepEqual(writes, []);
    assert.equal(co.state.chatMemory.length, 1);
});
test("failed applied checkpoint leaves a writing marker, with no automatic replay", async (t) => {
    const { co, plugin, writes, calls } = sunday(t);
    const save = plugin.saveRuntimeStateData;
    plugin.saveRuntimeStateData = async (data) => {
        if (data.weeklyRefresh?.phase === "applied") throw Error("disk");
        await save(data);
    };
    await co.tick();
    assert.equal(writes.length, 1);
    assert.deepEqual(calls, []);
    await plugin.loadSettings();
    const restored = new CompanionRuntime(plugin);
    assert.equal(restored.state.weeklyRefresh?.phase, "writing");
    await restored.tick();
    assert.equal(writes.length, 1);
    assert.equal(restored.state.chatMemory.length, 1);
    assert.equal(restored.profile.resendableId(), null);
});
test("a pending delivery is not replayed, and a different recipient cannot receive it", async (t) => {
    const { co, plugin, calls } = sunday(t);
    const save = plugin.saveRuntimeStateData;
    plugin.saveRuntimeStateData = async (data) => {
        if (data.weeklyRefresh?.delivery === "sent") throw Error("disk");
        await save(data);
    };
    await co.tick();
    await plugin.loadSettings();
    const restored = new CompanionRuntime(plugin);
    await restored.tick();
    assert.equal(restored.state.weeklyRefresh?.delivery, "pending");
    const id = restored.profile.resendableId();
    assert.ok(id);
    plugin.settings.owner_chat_id = 42;
    assert.equal((await restored.profile.resendProfile(id)).ok, false);
    assert.equal(calls.length, 1);
});

test("late manual refresh does not retry on a later Sunday after an uncertain write", async (t) => {
    const { co, prompts } = sunday(t);
    co.state.weeklyRefresh = {
        phase: "writing",
        period: "2026-12-13",
        startedAt: Date.now() - 604800000,
        attempts: 1,
        id: "earlier",
    };
    await co.tick();
    assert.equal(prompts.length, 0);
    await co.profile.profileUpdate({ manual: true });
    assert.equal(prompts.length, 1);
});

test("interrupted generation on reload consumes a retry, without immediate duplicate execution", async (t) => {
    const { co, plugin } = sunday(t);
    co.state.weeklyRefresh = {
        phase: "generating",
        period: "2026-12-20",
        startedAt: Date.now(),
        attempts: 1,
        id: "earlier",
    };
    await plugin.saveRuntimeState();
    await plugin.loadSettings();
    const restored = new CompanionRuntime(plugin);
    let n = 0;
    restored.llm = async () => {
        n++;
        return profileAnswer;
    };
    await restored.tick();
    assert.equal(n, 0);
    t.mock.timers.tick(600000);
    await restored.tick();
    assert.equal(n, 1);
    assert.equal(restored.state.weeklyRefresh?.attempts, 2);
});

test("manual refresh and /me report the same delivery state after a failed send", async (t) => {
    const h = sunday(t);
    h.co.send = async () => false;
    await h.receive("/profile");
    await h.receive("/me");
    assert.equal(
        h.calls.filter((c) => String(c.payload.text).includes(h.co.profile.profileStatus())).length,
        2,
    );
    assert.equal(h.prompts.length, 1);
});
