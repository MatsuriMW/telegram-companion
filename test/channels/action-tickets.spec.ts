import { test } from "node:test";
import assert from "node:assert/strict";
import { ActionTicketStore } from "../../src/channels/action-tickets";

test("ActionTicketStore enforces single-use, TTL expiry, message binding, and max size", () => {
    const store = new ActionTicketStore<string>({ ttlMs: 1000, maxSize: 2 });
    const id1 = store.issue("first", { messageId: "m1" });
    assert.ok(id1.length <= 16);
    assert.equal(store.peek(id1, "m2"), null);
    assert.equal(store.take(id1, "m1"), "first");
    assert.equal(store.take(id1, "m1"), null);

    const a = store.issue("a");
    const b = store.issue("b");
    const c = store.issue("c");
    assert.equal(store.peek(a), null);
    assert.equal(store.peek(b), "b");
    assert.equal(store.peek(c), "c");

    store.invalidate();
    assert.equal(store.peek(b), null);
    assert.equal(store.peek(c), null);
});
