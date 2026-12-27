import { test } from "node:test";
import assert from "node:assert/strict";
import { moment } from "obsidian";
import { companionHost } from "../support/companion-host";
import { composeReply } from "../../src/chat/compose-reply";

test("English chat instructions and model errors contain real line breaks", async (t) => {
    const { co, receive, calls, plugins } = companionHost(t);
    t.mock.method(console, "error", () => {});
    await receive("/chat");
    const messages = () =>
        calls.filter((c) => c.method === "sendMessage").map((c) => String(c.payload.text));
    assert.match(messages()[0], /Chat mode on<\/b>\nI'll/);
    co.state.chat!.last = Date.now() - 7 * 3600e3;
    const reply = await co.chat.chatReply("hello");
    assert.ok(reply);
    assert.match(reply, /\n\n<i>\(Still in chat mode/);
    co.llmFull = async () => {
        throw new Error("fixture");
    };
    const { html } = await composeReply(co, "so tired");
    assert.match(html, /\nForget the list/);
    plugins["nautilus-notify"] = {
        settings: {},
        pushInsight: async () => {
            throw new Error("fixture");
        },
    };
    await receive("/week");
    const lastEdit = calls.filter((c) => c.method === "editMessageText").pop();
    assert.doesNotMatch(messages().concat(html).join(""), /\\n/);
    assert.match(String(lastEdit?.payload.text), /finish\.\nTry sending it again/);
});

test("chat context selects recent mood lines using the chat recognition rules", async (t) => {
    const { co, put, prompts } = companionHost(t);
    put(
        moment().subtract(10, "days").format("[Daily/]YYYY-MM-DD[.md]"),
        "- so tired yesterday\n- unrelated line",
    );
    await composeReply(co, "hello");
    assert.match(prompts[0], /so tired yesterday/);
    assert.doesNotMatch(prompts[0], /unrelated line/);
});

test("provider errors never forward credentials or private response text", async (t) => {
    const { co, receive, calls } = companionHost(t);
    const logs: string[] = [];
    t.mock.method(console, "error", (...args: unknown[]) => logs.push(args.join(" ")));
    co.llmFull = async () => {
        throw Error("private-response-example");
    };
    await receive("/summary");
    await receive("/chat");
    await receive("example");
    assert.doesNotMatch(JSON.stringify([logs, calls, co.state.chat]), /private-response-example/);
});
