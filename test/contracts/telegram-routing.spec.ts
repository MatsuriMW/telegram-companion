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
test("framework task precedes custom commands, aliases and links keep their routes", async (t) => {
    const h = companionHost(t, {
        custom_commands: [
            { words: "/task,复盘", kind: "ask", target: "", path: "", format: "", prompt: "check" },
            { words: "开聊", kind: "alias", target: "chat", path: "", format: "", prompt: "" },
        ],
    });
    await h.receive("/task A", { entities: [{ type: "bot_command", offset: 0, length: 5 }] });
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
    for (const data of ["co|vtxt|gone", "unknown"]) {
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
    assert.equal(h.calls.filter((c) => c.method === "answerCallbackQuery").length, 2);
    assert.equal(h.writes.length, 0);
});
