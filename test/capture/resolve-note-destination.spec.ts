import assert from "node:assert/strict";
import { test, describe } from "node:test";
import { isTask } from "../../src/capture/resolve-note-destination";
import type { MessageUpdate } from "../../src/telegram/inbound-message";
describe("isTask", () => {
    function createMockMessage(text: string): MessageUpdate {
        return {
            message_id: 1,
            from: {
                id: 123,
                is_bot: false,
                first_name: "Test",
                username: "testuser",
            },
            chat: {
                id: 123,
                first_name: "Test",
                username: "testuser",
                type: "private",
            },
            date: 1626847200,
            text,
        } as MessageUpdate;
    }

    test("returns true for /todo command", () => {
        const msg = createMockMessage("/todo Buy groceries");
        assert.strictEqual(isTask(msg), true);
    });

    test("returns true for /TODO (uppercase)", () => {
        const msg = createMockMessage("/TODO Buy groceries");
        assert.strictEqual(isTask(msg), true);
    });

    test("returns true for /Todo (mixed case)", () => {
        const msg = createMockMessage("/Todo Buy groceries");
        assert.strictEqual(isTask(msg), true);
    });

    test("returns true for /todo with leading spaces", () => {
        const msg = createMockMessage("  /todo Buy groceries");
        assert.strictEqual(isTask(msg), true);
    });

    test("returns false for regular text", () => {
        const msg = createMockMessage("Hello world");
        assert.strictEqual(isTask(msg), false);
    });

    test("returns false for other commands", () => {
        const msg = createMockMessage("/start");
        assert.strictEqual(isTask(msg), false);
    });

    test("returns false for /todoword (starts with /todo)", () => {
        const msg = createMockMessage("/todoword something");
        assert.strictEqual(isTask(msg), false);
    });

    test("returns false for text containing /todo", () => {
        const msg = createMockMessage("This is a /todo in the middle");
        assert.strictEqual(isTask(msg), false);
    });

    test("returns false for empty text", () => {
        const msg = createMockMessage("");
        assert.strictEqual(isTask(msg), false);
    });

    test("returns false for undefined text", () => {
        const msg = {
            message_id: 1,
            from: {
                id: 123,
                is_bot: false,
                first_name: "Test",
            },
            chat: {
                id: 123,
                first_name: "Test",
                type: "private",
            },
            date: 1626847200,
        } as MessageUpdate;
        assert.strictEqual(isTask(msg), false);
    });

    test("returns true for /todo only (no description)", () => {
        const msg = createMockMessage("/todo");
        assert.strictEqual(isTask(msg), true);
    });

    test("returns true for /todo with trailing spaces", () => {
        const msg = createMockMessage("/todo   ");
        assert.strictEqual(isTask(msg), true);
    });
});
