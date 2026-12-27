import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { commandRecipes, recipeConflict } from "../../src/commands/command-recipes";
import type { CustomCommand } from "../../src/commands/custom-command";
import { companionHost } from "../support/companion-host";
import { helpDocument } from "../../src/telegram/commands/command-menu";
import { customMenuCommands } from "../../src/commands/custom-command-menu";
import { renderTelegramMessage } from "../../src/channels/render-telegram-message";

function guideCommands(lang: string): CustomCommand[] {
    const guide = readFileSync("docs/getting-started." + lang + ".md", "utf8");
    return [
        ...guide.matchAll(
            /^\| `([^`]+)` \| (记到笔记|问模型|Save to a note|Ask the model) \| `([^`]+)` \|$/gm,
        ),
    ].map(([, words, action, value]) => {
        const note = action === "记到笔记" || action === "Save to a note";
        return {
            words,
            kind: note ? "note" : "ask",
            target: "help",
            path: "",
            format: note ? value : "",
            prompt: note ? "" : value,
        };
    });
}

for (const lang of ["zh-CN", "en"]) {
    const zh = lang === "zh-CN";
    const recipes = guideCommands(lang);
    const [decision, catchup, next] = recipes;
    const specRows = readFileSync("specs/SPEC.md", "utf8")
        .split(/\r?\n/)
        .map((row) => row.split("|").map((c) => c.trim()))
        .filter((cols) => cols[3] === "note" || cols[3] === "ask");
    test(
        lang +
            " guide offers three ordinary custom commands, listed in help without changing the slash menu",
        (t) => {
            assert.deepEqual(
                recipes.map((c) => c.words),
                zh ? ["决策", "切换", "干嘛"] : ["decision", "catchup", "nextstep"],
            );
            assert.deepEqual(
                recipes.map((c) => c.kind),
                ["note", "ask", "ask"],
            );
            assert.deepEqual(recipes, commandRecipes(zh));
            assert.deepEqual(
                specRows.map((cols) => [cols[zh ? 1 : 2], cols[3]]),
                recipes.map((c) => [c.words, c.kind]),
            );
            const h = companionHost(t, {
                custom_commands: recipes,
                is_custom_file: true,
                custom_file_path: "Inbox.md",
            });
            const help = renderTelegramMessage(helpDocument(h.plugin).blocks);
            for (const c of recipes) assert.ok(help.includes("<code>" + c.words + "</code>"));
            assert.deepEqual(customMenuCommands(recipes), []);
            assert.doesNotMatch(help, /today's daily note/i);
        },
    );
    for (const mode of ["record", "chat", "off"]) {
        test(
            lang + " recipes in " + mode + " mode have a single effect and preserve the mode",
            async (t) => {
                t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 8, 12, 14, 5) });
                const h = companionHost(t, {
                    custom_commands: recipes,
                    stamp_time: true,
                    as_list_items: true,
                });
                h.co.cfg.enabled = mode !== "off";
                if (mode === "chat") await h.receive("/chat");
                const active = mode === "chat" ? "explicit" : false;
                assert.equal(h.co.chat.chatActive(), active);
                h.calls.length = 0;
                await h.receive(decision.words + "：Atlas $&");
                assert.deepEqual(h.writes, ["Daily/2026-09-12.md"]);
                assert.equal(h.notes.get(h.writes[0]), "- #" + decision.words + " 14:05 Atlas $&");
                assert.equal(h.calls.filter((c) => c.method === "setMessageReaction").length, 1);
                assert.equal(h.prompts.length, 0);
                assert.equal(h.co.chat.chatActive(), active);
                const reads = t.mock.method(h.co.journal, "collect");
                const profile = t.mock.method(h.co.note, "profileText");
                const history = structuredClone(h.co.state.chat?.history);
                for (const [i, recipe] of [catchup, next].entries()) {
                    h.calls.length = 0;
                    const body = i ? "15 min" : "Atlas";
                    await h.receive(recipe.words + " " + body);
                    const replies = h.calls.filter(
                        (c) => c.method === "sendMessage" && !c.payload.disable_notification,
                    );
                    assert.equal(replies.length, 1);
                    if (mode === "off") {
                        assert.match(String(replies[0].payload.text), /turn on the companion/);
                        assert.equal(h.prompts.length, 0);
                    } else {
                        assert.equal(h.prompts.length, i + 1);
                        assert.ok(h.prompts[i].includes(recipe.prompt.replace("{{text}}", body)));
                        assert.ok(h.prompts[i].includes("Atlas $&"));
                    }
                    assert.equal(reads.mock.callCount(), mode === "off" ? 0 : i + 1);
                    assert.equal(profile.mock.callCount(), mode === "off" ? 0 : i + 1);
                    assert.deepEqual(h.co.state.chat?.history, history);
                    assert.equal(h.writes.length, 1);
                    assert.equal(h.co.chat.chatActive(), active);
                }
            },
        );
    }
}

test("a longer command wins, empty decisions prompt, and the default path respects a custom inbox", async (t) => {
    const commands = guideCommands("zh-CN");
    const longer = { ...commands[0], words: "决策 复查", format: "- review {{text}}" };
    const h = companionHost(t, {
        custom_commands: [...commands, longer],
        is_custom_file: true,
        custom_file_path: "Inbox.md",
        stamp_time: true,
    });
    await h.receive("决策！");
    assert.equal(h.writes.length, 0);
    await h.receive("决策 复查 网站");
    assert.deepEqual(h.writes, ["Inbox.md"]);
    assert.match(h.notes.get("Inbox.md")!, /^- \*\*\d\d:\d\d\*\* review 网站$/);
    await h.receive("决策 采用新布局");
    assert.match(h.notes.get("Inbox.md")!, /\n- #决策 \d\d:\d\d 采用新布局$/);
    assert.equal(h.writes.length, 2);
    assert.equal(h.prompts.length, 0);
});

test("recipes are opt-in and compare every normalized trigger, including chat and catchphrases", (t) => {
    const { plugin } = companionHost(t);
    const settings = plugin.settings;
    const [recipe] = commandRecipes(false);
    assert.deepEqual(settings.custom_commands, []);
    assert.equal(recipeConflict(settings, recipe), undefined);
    settings.custom_commands = [{ ...recipe, kind: "alias", words: "other， DECISION 、last" }];
    assert.equal(recipeConflict(settings, recipe), "command");
    settings.custom_commands[0].words = "decision log,decisions";
    assert.equal(recipeConflict(settings, recipe), undefined);
    settings.companion.chatWords = "hey,Decision";
    assert.equal(recipeConflict(settings, recipe), "chat");
    settings.companion.chatWords = "";
    settings.companion.quips = [
        { kind: "reply", words: "hi\nDecision", chat: false, happy: false, replies: "hello" },
    ];
    assert.equal(recipeConflict(settings, recipe), "quip");
    recipe.words = "edited";
    assert.equal(commandRecipes(false)[0].words, "decision");
});
