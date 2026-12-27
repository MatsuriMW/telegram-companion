import { test } from "node:test";
import assert from "node:assert/strict";
import type { Context } from "grammy";
import { companionHost, deferred } from "../../support/companion-host";
import { thinkingStages } from "../../../src/telegram/delivery/show-progress";

test("thinkingStages ignores inherited prototype keys and falls back to chat", () => {
    const chat = thinkingStages("chat");
    assert.deepEqual(thinkingStages("toString"), chat);
    assert.deepEqual(thinkingStages("constructor"), chat);
    assert.deepEqual(thinkingStages("unknown"), chat);
});

for (const phase of ["thinking", "recording", "failure"] as const) {
    test("progress cleanup during " + phase, async (t) => {
        const { co } = companionHost(t);
        const started = deferred<void>(),
            done = deferred<string>();
        const calls: string[] = [];
        t.mock.method(console, "error", () => {});
        const clear = t.mock.method(window, "clearInterval");
        const ctx = {
            reply: async (text: string) => {
                calls.push(text);
                return { chat: { id: 1 }, message_id: 2 };
            },
            replyWithChatAction: async () => {},
            api: {
                deleteMessage: async () => {
                    calls.push("deleted");
                },
                editMessageText: async () => {
                    calls.push("edited");
                },
            },
        } as unknown as Context;
        const pending = co.progress.withThinking(
            ctx,
            ["started"],
            async () => {
                if (phase === "failure") throw Error("fixture");
                if (phase === "recording") return "answer";
                started.resolve();
                return done.promise;
            },
            undefined,
            phase === "recording"
                ? async () => {
                      started.resolve();
                      await done.promise;
                  }
                : undefined,
        );
        if (phase !== "failure") {
            await started.promise;
            co.dispose();
            done.resolve("late answer");
        }
        assert.equal(await pending, null);
        assert.equal(clear.mock.callCount(), 1);
        assert.deepEqual(
            calls,
            phase === "failure"
                ? ["started", "edited"]
                : phase === "recording"
                  ? ["started", "edited", "deleted"]
                  : ["started", "deleted"],
        );
    });
}

test("withThinking sends sanitized and chunked HTML replies via replySafeHtml", async (t) => {
    const { co } = companionHost(t);
    const sent: { text: string; opts?: Record<string, unknown> }[] = [];
    const ctx = {
        reply: async (text: string, opts?: Record<string, unknown>) => {
            sent.push({ text, opts });
            return { chat: { id: 1 }, message_id: sent.length };
        },
        replyWithChatAction: async () => {},
        api: {
            deleteMessage: async () => {},
            editMessageText: async () => {},
        },
    } as unknown as Context;
    const html = "<b>" + "x".repeat(2200) + "\n\n" + "y".repeat(2200) + "</b>";
    await co.progress.withThinking(ctx, ["thinking"], async () => html);
    assert.equal(sent.length, 3);
    assert.equal(sent[1].opts?.parse_mode, "HTML");
    assert.ok(sent[1].text.endsWith("</b>"));
    assert.ok(sent[2].text.startsWith("<b>"));
});
