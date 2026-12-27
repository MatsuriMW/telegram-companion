import { Context } from "grammy";
import { sendVoice } from "../../src/telegram/delivery/reply-to-chat";
import { setBackend, backendChoices } from "../../src/models/model-backends";
import { test } from "node:test";
import assert from "node:assert/strict";
import { moment } from "obsidian";
import { companionHost } from "../support/companion-host";

const today = () => moment().format("[Daily/]YYYY-MM-DD[.md]");
test("manual delivery rejects strangers and advances the accepted offset", async (t) => {
    const h = companionHost(t);
    h.updates.push(h.update("ignore", {}, 99), h.update("record"));
    await h.telegram.poller.getUpdates();
    assert.equal(h.notes.get(today()), "record");
    assert.deepEqual(
        h.calls.filter((c) => c.method === "getUpdates").map((c) => c.payload.offset),
        [1, 3],
    );
});
test("framework todo precedes custom commands, empty todo guides without writing, aliases and links keep their routes", async (t) => {
    const h = companionHost(t, {
        custom_commands: [
            { words: "/todo,复盘", kind: "ask", target: "", path: "", format: "", prompt: "check" },
            { words: "开聊", kind: "alias", target: "chat", path: "", format: "", prompt: "" },
        ],
    });
    await h.receive("/todo", { entities: [{ type: "bot_command", offset: 0, length: 5 }] });
    assert.equal(h.notes.get(today()), undefined);
    await h.receive("/todo A", { entities: [{ type: "bot_command", offset: 0, length: 5 }] });
    assert.equal(h.notes.get(today()), "- [ ] A");
    await h.receive("复盘：项目");
    assert.match(h.prompts[0], /check\n\n项目/);
    await h.receive("开聊！");
    assert.equal(h.co.chat.chatActive(), "explicit");
    await h.receive("https://example.org");
    await h.receive("", {
        text: undefined,
        photo: [{ file_id: "photo", file_unique_id: "id", width: 1, height: 1 }],
        caption: "picture",
    });
    await h.receive("退出");
    assert.equal(h.co.chat.chatActive(), false);
    assert.equal(h.prompts.length, 1);
    assert.equal(h.notes.get(today()), "- [ ] A\nhttps://example.org\npicture");
});
test("record and close the day, chat and refresh on Sunday", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 20, 22, 30) });
    const h = companionHost(t);
    h.put(today(), "");
    await h.receive("journal sample");
    await h.receive("睡了");
    assert.match(h.prompts[0], /journal sample/);
    await h.receive("/chat");
    await h.receive("chat sample");
    await h.receive("退出");
    await h.co.tick();
    assert.equal(h.prompts.length, 3);
    assert.match(h.prompts[2], /chat sample/);
    assert.doesNotMatch(h.notes.get(today())!, /chat sample/);
    assert.match(h.notes.get(h.co.cfg.profilePath)!, /progress/);
});
test("expired voice buttons and foreign callbacks do not write notes", async (t) => {
    const h = companionHost(t);
    for (const data of [
        "co|vtxt|gone",
        "unknown",
        "co|model|cli:opus|extra",
        "co|persona|off|extra",
    ]) {
        const { message, update_id } = h.update("");
        await h.bot.handleUpdate({
            update_id,
            callback_query: {
                id: String(update_id),
                data,
                message,
                from: message!.from!,
                chat_instance: "x",
            },
        });
    }
    assert.equal(h.calls.filter((c) => c.method === "answerCallbackQuery").length, 4);
    assert.ok(!h.calls.some((c) => c.method === "editMessageText"));
    assert.equal(h.co.cfg.cliModel, "");
    assert.equal(h.writes.length, 0);
});

test("manual fetch consumes rejected and pairing updates once, including a rejected tail", async (t) => {
    const h = companionHost(t, { allow_users: [] });
    h.updates.push(h.update(h.plugin.pairing.renew()), h.update("ignore", {}, 88));
    await h.telegram.poller.getUpdates();
    assert.deepEqual(
        h.calls.filter((c) => c.method === "getUpdates").map((c) => c.payload.offset),
        [1, 3],
    );
    assert.equal(h.writes.length, 0);
    assert.deepEqual(h.saved().allow_users, ["1"]);
});

test("simultaneous fetches share one batch and do not acknowledge a thrown handler", async (t) => {
    const h = companionHost(t);
    const updates = [h.update("first"), h.update("second")];
    const offsets: number[] = [];
    t.mock.method(h.bot.api, "getUpdates", async ({ offset }: { offset: number }) => {
        offsets.push(offset);
        return updates.filter((u) => u.update_id >= offset);
    });
    const seen: number[] = [];
    t.mock.method(h.bot, "handleUpdate", async ({ update_id }: { update_id: number }) => {
        seen.push(update_id);
        if (seen.length === 2) throw Error("interrupted");
    });
    const fetch = () => h.telegram.poller.getUpdates();
    await assert.rejects(Promise.all([fetch(), fetch()]));
    await fetch();
    assert.deepEqual(seen, [1, 2, 2]);
    assert.deepEqual(offsets, [1, 2, 3]);
});

test("additional allowed accounts cannot redirect scheduled deliveries", async (t) => {
    const h = companionHost(t, { allow_users: ["1", "2"] });
    await h.receive("also allowed", {}, 2);
    assert.equal(h.notes.get(today()), "also allowed");
    assert.equal(h.co.owner(), 1);
});

test("an invalid capture template cannot block unrelated commands or claim a write", async (t) => {
    const h = companionHost(t, { message_template: "{{#unclosed}}" });
    await h.receive("/chat");
    assert.equal(h.co.chat.chatActive(), "explicit");
    await h.receive("https://example.org");
    assert.deepEqual(h.writes, []);
    assert.ok(!h.calls.some((c) => c.method === "setMessageReaction"));
});

test("model callbacks accept exactly the currently offered ids", async (t) => {
    const { co } = companionHost(t);
    for (const id of ["toString", "constructor", "openai", "cli:unknown", "cli:opus:more"]) {
        assert.equal(setBackend(co.cfg, id), false);
        assert.equal(co.cfg.backend, "cli");
        assert.equal(co.cfg.cliModel, "");
    }
    for (const choice of backendChoices(co.cfg)) assert.ok(setBackend(co.cfg, choice.id));
});

test("voice-only chat falls back to one text message when synthesis returns no audio", async (t) => {
    const h = companionHost(t);
    t.mock.method(h.co.voice, "speak", async () => null);
    const ctx = new Context(h.update("hello"), h.bot.api, h.bot.botInfo);
    await sendVoice(ctx, h.co, "<b>reply</b>", undefined, true);
    assert.deepEqual(
        h.calls.filter((c) => c.method === "sendMessage").map((c) => c.payload.text),
        ["<b>reply</b>"],
    );
});

test("an OpenAI-compatible local model does not need a key to appear on the menu", (t) => {
    const { co } = companionHost(t);
    co.cfg.openaiBase = "http://localhost:11434/v1";
    co.cfg.openaiModel = "local";
    assert.equal(setBackend(co.cfg, "openai"), true);
    assert.equal(co.cfg.backend, "openai");
});

test("auto-chat long message saves with co|chat|<id> hint that chats once without editing the note", async (t) => {
    const h = companionHost(t);
    h.co.llmFull = async (prompt) => {
        h.prompts.push(prompt);
        return { text: "chat-followup", backend: "cli" };
    };
    await h.co.chat.chatStart("auto");
    const long = "长".repeat(105);
    await h.receive(long);
    const written = h.notes.get(today());
    assert.equal(written, long);
    const hintCall = h.calls
        .filter((c) => c.method === "sendMessage" && c.payload.reply_markup)
        .pop();
    assert.ok(hintCall);
    assert.equal(hintCall.payload.disable_notification, true);
    const data = (
        hintCall.payload.reply_markup as { inline_keyboard: { callback_data: string }[][] }
    ).inline_keyboard[0][0].callback_data;
    assert.match(data, /^co\|chat\|/);

    const sendCb = async () => {
        const { message, update_id } = h.update("");
        await h.bot.handleUpdate({
            update_id,
            callback_query: {
                id: String(update_id),
                data,
                message,
                from: message!.from!,
                chat_instance: "x",
            },
        });
    };
    await sendCb();
    assert.equal(h.prompts.length, 1);
    assert.ok(h.prompts[0].includes(long));
    assert.equal(h.notes.get(today()), written);
    assert.ok(
        h.calls.some(
            (c) => c.method === "sendMessage" && String(c.payload.text) === "chat-followup",
        ),
    );

    // Replaying the consumed callback must expire cleanly without calling the model again.
    await sendCb();
    assert.equal(h.prompts.length, 1);
    assert.match(
        String(h.calls.filter((c) => c.method === "answerCallbackQuery").pop()?.payload.text),
        /expired/i,
    );
});
