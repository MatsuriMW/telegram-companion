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

    test("returns true for /task command", () => {
        const msg = createMockMessage("/task Buy groceries");
        assert.strictEqual(isTask(msg), true);
    });

    test("returns true for /TASK (uppercase)", () => {
        const msg = createMockMessage("/TASK Buy groceries");
        assert.strictEqual(isTask(msg), true);
    });

    test("returns true for /Task (mixed case)", () => {
        const msg = createMockMessage("/Task Buy groceries");
        assert.strictEqual(isTask(msg), true);
    });

    test("returns true for /task with leading spaces", () => {
        const msg = createMockMessage("  /task Buy groceries");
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

    test("returns false for /taskword (starts with /task)", () => {
        const msg = createMockMessage("/taskword something");
        assert.strictEqual(isTask(msg), false);
    });

    test("returns false for text containing /task", () => {
        const msg = createMockMessage("This is a /task in the middle");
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

    test("returns true for /task only (no description)", () => {
        const msg = createMockMessage("/task");
        assert.strictEqual(isTask(msg), true);
    });

    test("returns true for /task with trailing spaces", () => {
        const msg = createMockMessage("/task   ");
        assert.strictEqual(isTask(msg), true);
    });
});
