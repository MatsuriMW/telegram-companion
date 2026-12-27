import assert from "node:assert/strict";
import { test } from "node:test";
import { profileAnswer, deferred, companionHost } from "../support/companion-host";
import { CompanionRuntime } from "../../src/plugin/companion-runtime";

test("concurrent full requests are refused and queued digests re-read pending input", async (t) => {
    const { co, notes, prompts } = companionHost(t);
    co.state.chatMemory = [{ text: "old", mood: "chat", at: 1 }];
    const start = deferred<void>(),
        reply = deferred<string>();
    co.llm = async (prompt) => {
        prompts.push(prompt);
        if (prompts.length === 1) {
            start.resolve();
            return reply.promise;
        }
        return profileAnswer.replace("progress", "more");
    };
    const weekly = co.profile.profileUpdate();
    await start.promise;
    assert.equal((await co.profile.profileUpdate({ manual: true })).ok, false);
    co.state.chatMemory = [...co.state.chatMemory, { text: "NEW_ITEM", mood: "chat", at: 2 }];
    const inc = co.profile.digestChat({ force: true });
    reply.resolve(profileAnswer);
    assert.equal((await weekly).ok, true);
    assert.equal((await inc).noted, true);
    assert.equal(prompts.length, 2);
    assert.doesNotMatch(prompts[0], /NEW_ITEM/);
    assert.match(prompts[1], /NEW_ITEM/);
    assert.equal(co.state.chatMemory.length, 1);
    assert.equal(co.state.chatMemory[0].d, 1);
    assert.match(notes.get(co.cfg.profilePath)!, /more/);
});
test("manual edits to Recently win, other sections survive successful writes", async (t) => {
    const { co, put, notes } = companionHost(t);
    const path = co.cfg.profilePath;
    const original = "- About\r\n- 🔄 Recently\r\n\t- Old\r\n";
    put(path, original);
    co.state.chatMemory = [{ text: "retain", mood: "chat", at: 1 }];
    co.llm = async () => {
        put(path, original.replace("Old", "Personal"));
        return profileAnswer;
    };
    assert.equal((await co.profile.profileUpdate()).ok, false);
    assert.equal(co.state.weeklyRefresh?.failure, "conflict");
    assert.equal(co.state.chatMemory.length, 1);
    assert.match(notes.get(path)!, /Personal/);
    co.llm = async () => {
        put(path, notes.get(path)!.replace("About", "Handwritten"));
        return profileAnswer;
    };
    assert.equal((await co.profile.profileUpdate()).ok, true);
    assert.match(notes.get(path)!, /Handwritten\r\n- 🔄 Recently/);
});
test("a failed settings write cannot poison the next save or reorder snapshots", async (t) => {
    const { plugin } = companionHost(t);
    const gate = deferred<void>(),
        entered = deferred<void>();
    const values: string[] = [];
    plugin.saveData = async (data) => {
        values.push(data.forward_tag);
        if (values.length === 1) {
            entered.resolve();
            await gate.promise;
            throw Error("disk");
        }
    };
    plugin.settings.forward_tag = "one";
    const first = plugin.saveSettings();
    plugin.settings.forward_tag = "two";
    const next = plugin.saveSettings();
    plugin.settings.forward_tag = "three";
    await entered.promise;
    assert.deepEqual(values, ["one"]);
    gate.resolve();
    await assert.rejects(first);
    await next;
    assert.deepEqual(values, ["one", "two"]);
});
test("repeated suggestion acceptance writes exactly once even across a reload", async (t) => {
    const { co, notes, plugin } = companionHost(t);
    co.llm = async () => profileAnswer + "- About｜Only once";
    await co.profile.profileUpdate();
    const id = co.state.sugs!.items[0].id;
    await Promise.all([co.profile.review("pok", id), co.profile.review("pok", id)]);
    await plugin.loadSettings();
    await new CompanionRuntime(plugin).profile.review("pok", id);
    assert.equal(notes.get(co.cfg.profilePath)!.split("Only once").length, 2);
});
test("a malformed digest never consumes pending input", async (t) => {
    const { co } = companionHost(t);
    co.state.chatMemory = [{ text: "pending", at: 2, mood: "happy" }];
    co.llm = async () => "no delimiters";
    assert.equal((await co.profile.digestChat({ force: true })).ok, false);
    assert.equal(co.state.chatMemory[0].d, undefined);
});
test("unloading during a model request prevents stale profile writes", async (t) => {
    const { co, writes, calls } = companionHost(t);
    co.llm = async () => {
        co.dispose();
        return profileAnswer;
    };
    assert.equal((await co.profile.profileUpdate()).ok, false);
    assert.deepEqual(writes, []);
    assert.deepEqual(calls, []);
});

test("only the exact approved section in the original note may be edited", async (t) => {
    const { co, put, notes } = companionHost(t);
    const path = co.cfg.profilePath;
    const yaml = "---\r\n- About\r\n---\r\n";
    put(path, yaml + "- About work\r\n- About\r\n");
    co.llm = async () => profileAnswer + "- About｜Personal\n- About work｜Work only";
    await co.profile.profileUpdate();
    const [personal, work] = co.state.sugs!.items;
    await co.profile.review("pok", personal.id);
    assert.ok(notes.get(path)!.startsWith(yaml + "- About work\r\n- About\r\n\t- Personal\r\n"));
    co.cfg.profilePath = "other.md";
    put("other.md", "- About work");
    await co.profile.review("pok", work.id);
    assert.equal(notes.get("other.md"), "- About work");
});

test("a changed private chat target cannot receive an in-flight digest", async (t) => {
    const { co, plugin, calls } = companionHost(t);
    co.state.chatMemory = [{ text: "private", at: 1, mood: "happy" }];
    co.llm = async () => {
        plugin.settings.owner_chat_id = 99;
        return profileAnswer;
    };
    const result = await co.profile.digestChat({ force: true });
    assert.equal(result.ok, false);
    assert.deepEqual(calls, []);
});
