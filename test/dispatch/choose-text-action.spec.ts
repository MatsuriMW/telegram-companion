import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseTextAction } from "../../src/dispatch/choose-text-action";
import { defaultCompanionSettings } from "../../src/settings/companion-settings";
import { builtins } from "../../src/commands/builtin-actions";

type Options = Parameters<typeof chooseTextAction>[0];
const options: Options = {
    text: "",
    commands: [],
    aliases: builtins(),
    cfg: {
        quipsOn: defaultCompanionSettings().quipsOn,
        quips: defaultCompanionSettings().quips,
        chatWords: "来聊",
    },
    inChat: false,
    replyingToBot: false,
    reminders: { pushWorkout: false, pushStale: false, pushCards: false, pushInsight: false },
    schedule: { markDay: false, tgBreakStart: false, tgBreakEnd: false, capacityText: false },
};
const choose = (text: string, extra: Partial<Options> = {}) =>
    chooseTextAction({ ...options, text, ...extra });
test("custom commands precede builtins in text and aliases expand exactly once", () => {
    const alias = {
        kind: "alias" as const,
        words: "帮助",
        target: "chat",
        path: "",
        prompt: "",
        format: "",
    };
    assert.deepEqual(
        choose("帮助！", { commands: [alias, { ...alias, words: "/chat", target: "sleep" }] }),
        { kind: "companion", command: "enter" },
    );
    assert.equal(choose("帮助", { commands: [{ ...alias, kind: "note" }] }).kind, "note");
    assert.equal(choose("帮助", { commands: [{ ...alias, kind: "ask" }], cfg: null }).kind, "ask");
});
test("nap return precedes wake and missing optional capabilities fall through", () => {
    const schedule = { ...options.schedule, markDay: true, tgBreakEnd: true };
    assert.deepEqual(choose("醒了", { schedule: { ...schedule, breakWord: "午睡" } }), {
        kind: "schedule",
        command: "resume",
    });
    assert.deepEqual(choose("醒了", { schedule }), {
        kind: "schedule",
        command: "mark",
        dayCmd: "wake",
        said: "醒了",
    });
    assert.equal(choose("睡了").kind, "sleep");
    assert.equal(choose("睡了", { cfg: null }).kind, "capture");
    assert.equal(choose("闪卡").kind, "capture");
    assert.equal(
        choose("闪卡", { reminders: { ...options.reminders, pushCards: true } }).kind,
        "reminder",
    );
    assert.deepEqual(choose("等你"), {
        kind: "private",
        request: { command: "wait", argument: "" },
    });
    assert.deepEqual(choose("项目 Atlas"), {
        kind: "private",
        request: { command: "brief", argument: "Atlas" },
    });
    assert.deepEqual(choose("查记忆 @Atlas 发布"), {
        kind: "private",
        request: { command: "recall", argument: "@Atlas 发布" },
    });
    assert.deepEqual(choose("/now", { agentDeck: true }), { kind: "now" });
    assert.deepEqual(choose("/review Atlas"), { kind: "review", project: "Atlas" });
    assert.deepEqual(choose("/me"), { kind: "me" });
    assert.deepEqual(choose("/chat voice"), { kind: "companion", command: "voice" });
});
test("task markers and links always save, long text depends on chat mode", () => {
    for (const text of ["记：明天", "TODO task", "https://example.org"])
        assert.equal(choose(text, { inChat: "explicit" }).kind, "capture");
    const long = "字".repeat(101);
    assert.deepEqual(choose(long, { inChat: "auto" }), {
        kind: "capture",
        noted: false,
        implicitFromAutoChat: true,
    });
    assert.deepEqual(choose(long, { inChat: false }), { kind: "capture", noted: false });
    assert.deepEqual(choose("记：" + long, { inChat: "auto" }), { kind: "capture", noted: true });
    assert.deepEqual(choose(long + " https://example.org", { inChat: "auto" }), {
        kind: "capture",
        noted: false,
    });
    assert.equal(choose(long, { inChat: "explicit" }).kind, "chat");
    assert.equal(choose("来聊 " + long, { inChat: "auto" }).kind, "chat");
});
