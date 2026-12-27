import assert from "node:assert/strict";
import { test } from "node:test";
import { ChatTurnQueue } from "../../src/chat/chat-turn-queue";
import { companionHost, deferred } from "../support/companion-host";

test("ChatTurnQueue runs first turn immediately and merges concurrent turns into one follow-up", async () => {
    const queue = new ChatTurnQueue();
    const first = deferred<string>();
    const second = deferred<string>();
    const seen: string[] = [];

    const run = (text: string) => {
        seen.push(text);
        return seen.length === 1 ? first.promise : second.promise;
    };

    const p1 = queue.enqueue("one", run);
    assert.deepEqual(seen, ["one"]);

    const p2 = queue.enqueue("two", run);
    const p3 = queue.enqueue("three", run);
    const p4 = queue.enqueue("four", run);
    assert.deepEqual(seen, ["one"]);

    first.resolve("r1");
    assert.deepEqual(await p1, { cancelled: false, value: "r1" });
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(seen, ["one", "two\nthree\nfour"]);

    second.resolve("r2");
    assert.deepEqual(await p2, { cancelled: true });
    assert.deepEqual(await p3, { cancelled: true });
    assert.deepEqual(await p4, { cancelled: false, value: "r2" });
});

test("ChatTurnQueue clear() cancels queued items without executing them", async () => {
    const queue = new ChatTurnQueue();
    const first = deferred<string>();
    const seen: string[] = [];

    const p1 = queue.enqueue("one", async (text) => {
        seen.push(text);
        return first.promise;
    });
    const p2 = queue.enqueue("two", async (text) => {
        seen.push(text);
        return text;
    });
    queue.clear();
    assert.deepEqual(await p2, { cancelled: true });
    first.resolve("done");
    assert.deepEqual(await p1, { cancelled: false, value: "done" });
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(seen, ["one"]);
});

test("ChatSession serializes rapid messages so history is never overwritten", async (t) => {
    const { co } = companionHost(t);
    const first = deferred<{ text: string; backend: "cli" }>();
    const second = deferred<{ text: string; backend: "cli" }>();
    let calls = 0;
    co.llmFull = async (prompt) => {
        calls++;
        if (calls === 1) return first.promise;
        assert.match(prompt, /one/);
        assert.match(prompt, /two\nthree/);
        return second.promise;
    };
    const r1 = co.chat.chatReply("one");
    const r2 = co.chat.chatReply("two");
    const r3 = co.chat.chatReply("three");
    await new Promise((r) => setImmediate(r));
    assert.equal(calls, 1);

    first.resolve({ text: "reply-1", backend: "cli" });
    assert.equal(await r1, "reply-1");
    await new Promise((r) => setImmediate(r));
    assert.equal(calls, 2);

    second.resolve({ text: "reply-2", backend: "cli" });
    assert.equal(await r2, null);
    assert.equal(await r3, "reply-2");
    assert.equal(co.state.chat?.history.length, 4);
});
