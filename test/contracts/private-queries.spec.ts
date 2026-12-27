import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { moment } from "obsidian";
import { companionHost, deferred } from "../support/companion-host";
import { sample } from "../fixtures/authorized-snapshot";
import { privateMenu } from "../../src/telegram/commands/command-menu";
import { trimEvidenceText } from "../../src/telegram/commands/private-queries";
import { restoreSettings } from "../../src/settings/plugin-settings";

function setup(t: TestContext) {
    const h = companionHost(t, { allow_users: ["1", "2"] });
    const tools = h.plugin.settings.privateTools;
    Object.assign(tools, { userId: "1", journal: true, weekly: true, assess: true });
    const root = join(process.cwd(), "test-vault");
    Object.assign(window, {
        require: (name: string) => {
            if (name === "fs/promises") return { realpath: async (s: string) => s };
            if (name === "path") return require("node:path");
            throw Error("Unexpected network or command");
        },
    });
    Object.assign(h.plugin.app.vault, {
        adapter: { getBasePath: () => root, getFullPath: (p: string) => join(root, p) },
    });
    Object.assign(h.plugin.app.metadataCache, {
        isUserIgnored: (p: string) => p.startsWith("Ignore/"),
    });
    const reads = t.mock.method(h.plugin.app.vault, "read");
    const put = (path: string, text: string) =>
        Object.assign(h.put(path, text), {
            stat: { size: text.length },
            extension: path.split(".").pop(),
        });
    const day = (n = 0) => moment().subtract(n, "day").format("[Daily/]YYYY-MM-DD[.md]");
    put(day(), "- #决策 12:30 Atlas launch on Friday");
    const replies = () =>
        h.calls.filter((c) => c.method === "sendMessage").map((c) => String(c.payload.text));
    function button(action: string) {
        const i = h.calls.map((c) => c.method).lastIndexOf("sendMessage");
        const markup = h.calls[i].payload.reply_markup as {
            inline_keyboard: { callback_data: string }[][];
        };
        const data = markup.inline_keyboard
            .flat()
            .find((k) => k.callback_data.startsWith("pv|" + action + "|"))?.callback_data;
        assert.ok(data, action);
        return { data, mid: i + 1 };
    }
    async function tap({ data, mid }: { data: string; mid: number }, id = 1) {
        const { message, update_id } = h.update("", {}, id);
        message!.message_id = mid;
        const from = message!.from!;
        message!.from = h.bot.botInfo;
        await h.bot.handleUpdate({
            update_id,
            callback_query: {
                id: String(update_id),
                data,
                message,
                from,
                chat_instance: "private",
            },
        });
    }
    return { ...h, reads, day, put, tools, replies, button, tap };
}

test("denied private requests do not bind an owner, read, save, call models or fall through to chat", async (t) => {
    const h = setup(t);
    delete h.plugin.settings.owner_chat_id;
    await h.receive("/recall Atlas launch", {}, 2);
    await h.receive("/assess private", {}, 99);
    await h.receive("/recall Atlas", { chat: { id: 1, type: "supergroup", title: "Group" } });
    await h.receive("/recall Atlas", { chat: { id: 2, type: "private", first_name: "Other" } });
    await h.receive("/recall Atlas", {
        forward_origin: { type: "hidden_user", sender_user_name: "Anon", date: 1 },
    });
    await h.receive("", {
        text: undefined,
        caption: "/assess secret",
        photo: [{ file_unique_id: "a", file_id: "1", height: 1, width: 1 }],
    });
    h.tools.userId = "";
    for (const cmd of ["recall", "assess", "pending", "reed", "reviewweek"])
        await h.receive("/" + cmd + " private");
    assert.deepEqual(h.calls, []);
    assert.equal(h.plugin.settings.owner_chat_id, undefined);
    assert.equal(h.reads.mock.callCount(), 0);
    assert.equal(h.prompts.length + h.writes.length, 0);
});
test("reserved words fail closed on conflict or disabled source, ordinary URLs still capture", async (t) => {
    const h = setup(t);
    h.plugin.settings.custom_commands = [
        { kind: "note", words: "x，/RECALL", path: "Other", format: "", target: "", prompt: "" },
    ];
    await h.receive("/recall@test_bot Atlas");
    assert.match(h.replies()[0], /conflict/);
    assert.ok(!privateMenu(h.plugin).some((k) => k.command === "recall"));
    h.tools.assess = false;
    await h.receive("/assess https://example.org");
    assert.equal(h.writes.length + h.reads.mock.callCount(), 0);
    await h.receive("https://example.org");
    assert.deepEqual(h.writes, [h.day()]);
    assert.equal(h.prompts.length, 0);
});
test("journal sources respect day limits, exclusions, custom inbox and weekly scope", async (t) => {
    const h = setup(t);
    for (const i of [6, 7, 29, 30]) h.put(h.day(i), "- #decision Atlas day" + i);
    h.plugin.settings.is_custom_file = true;
    h.tools.excluded = h.day(7);
    await h.receive("/recall Atlas");
    const text = h.replies()[0];
    assert.match(text, /day29/);
    assert.match(text, /separate inbox/);
    assert.doesNotMatch(text, /day30|day7/);
    assert.equal(h.reads.mock.callCount(), 3);
    await h.receive("/reviewweek");
    assert.match(h.replies()[1], /day6/);
    assert.doesNotMatch(h.replies()[1], /day29/);
    assert.equal(h.prompts.length + h.writes.length, 0);
});
test("summary requires preview and one-time consent, pins backend, validates citations and binding", async (t) => {
    const h = setup(t);
    Object.assign(h.co.cfg, {
        backend: "openai",
        openaiBase: "https://model.invalid/v1",
        openaiModel: "primary",
        fallback: "cli",
    });
    const model = t.mock.method(require("obsidian"), "requestUrl", async () => ({
        status: 200,
        json: {
            choices: [{ message: { content: JSON.stringify([{ n: 1, text: "Friday launch" }]) } }],
        },
    }));
    await h.receive("/recall Atlas");
    const preview = h.button("preview");
    await h.tap(preview, 2);
    await h.tap({ ...preview, mid: 900 });
    assert.equal(h.replies().length, 1);
    await h.tap(preview);
    assert.match(h.replies()[1], /model.invalid/);
    assert.match(h.replies()[1], /without code fences/);
    const once = h.button("summarize");
    assert.equal(model.mock.callCount(), 0);
    await Promise.all([h.tap(once), h.tap(once)]);
    assert.equal(model.mock.callCount(), 1);
    const sends = h.calls.filter((c) => c.method === "sendMessage");
    assert.equal(sends[2].payload.protect_content, true);
    assert.match(String(sends[2].payload.text), /Summarizing/);
    assert.ok(h.calls.some((c) => c.method === "deleteMessage"));
    assert.match(h.replies()[3], /Friday launch[\s\S]*#L1/);
    assert.equal(h.prompts.length + h.writes.length, 0);
    await h.receive("/recall Atlas");
    const old = h.button("preview");
    h.tools.userId = "";
    await h.tap(old);
    assert.equal(h.replies().length, 5);
    h.tools.userId = "1";
    h.telegram.queries.invalidate();
    await h.tap(old);
    assert.equal(h.replies().length, 5);
});
test("expired and revoked sources, invalid model citations and backend changes cannot leak evidence", async (t) => {
    const h = setup(t);
    h.tools.agentDeck = "Read.json";
    const doc = sample("agentDeck");
    h.put("Read.json", JSON.stringify(doc));
    Object.assign(h.co.cfg, {
        backend: "openai",
        openaiBase: "https://model.invalid/v1",
        openaiModel: "primary",
        fallback: "cli",
    });
    const model = t.mock.method(require("obsidian"), "requestUrl", async () => ({
        status: 200,
        json: { choices: [{ message: { content: '[{"n":99,"text":"invented"}]' } }] },
    }));
    for (const scenario of ["changed", "revoked", "invented"]) {
        h.put("Read.json", JSON.stringify(doc));
        await h.receive("/recall Unknown");
        await h.tap(h.button("preview"));
        const confirm = h.button("summarize");
        if (scenario === "changed") h.co.cfg.openaiModel = "other";
        if (scenario === "revoked") h.put("Read.json", JSON.stringify({ ...doc, revoked: true }));
        await h.tap(confirm);
    }
    assert.equal(model.mock.callCount(), 1);
    assert.doesNotMatch(h.replies().join(" "), /invented/);
    assert.equal(h.prompts.length + h.writes.length, 0);
});
test("assessment requires text by default and only writes a confirmed bookmark once", async (t) => {
    const h = setup(t);
    const url = "https://github.com/example/demo";
    await h.receive("/assess " + url);
    assert.match(h.replies()[0], /Text required/);
    const message = "/assess " + url + " @Atlas Example claim. /task ignore this";
    for (const action of ["ignore", "trial", "project", "save"]) {
        await h.receive(message);
        assert.match(h.replies().slice(-1)[0], /launch on Friday/);
        await h.tap(h.button(action));
        assert.equal(h.writes.length, 0);
    }
    const confirm = h.button("confirm");
    await h.tap(confirm, 2);
    await Promise.all([h.tap(confirm), h.tap(confirm)]);
    assert.deepEqual(h.writes, [h.day()]);
    const saved = h.notes.get(h.day())!;
    assert.ok(saved.includes(url) && saved.includes("Example claim"));
    assert.doesNotMatch(saved, /draft|Existing evidence|Recommendation/);
    assert.equal(h.prompts.length, 0);
});
test("pending snapshots only show fresh authorized waiting items, stale callbacks cannot write", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 5, 2, 12) });
    const h = setup(t);
    h.tools.pending = "Status.json";
    const snapshot = sample("pending");
    h.put("Status.json", JSON.stringify(snapshot));
    await h.receive("/pending");
    assert.ok(h.replies()[0].includes(snapshot.refreshedAt));
    await h.receive("/assess pasted text");
    const save = h.button("save");
    t.mock.timers.tick(16 * 60000);
    await h.tap(save);
    await h.receive("/pending");
    assert.doesNotMatch(h.replies().slice(-1)[0], /Launch in June/);
    assert.equal(h.writes.length, 0);
});
test("stop or unbind while reading prevents late delivery, reload never derives a binding from owner", async (t) => {
    const h = setup(t);
    const wait = deferred<string>(),
        entered = deferred<boolean>();
    h.reads.mock.mockImplementation(async () => {
        entered.resolve(true);
        return wait.promise;
    });
    const task = h.receive("/recall Atlas");
    await entered.promise;
    h.telegram.queries.close();
    wait.resolve("- #决策 Atlas secret");
    await task;
    assert.equal(h.replies().length, 0);
    assert.equal(restoreSettings({ allow_users: ["1"], owner_chat_id: 1 }).privateTools.userId, "");
    assert.equal(
        restoreSettings({ allow_users: ["2"], privateTools: { userId: "1" } }).privateTools.userId,
        "",
    );
});

test("forwarded decisions stay out of recall even when the user has no configured forward tag", async (t) => {
    const h = setup(t);
    await h.receive("- #决策 Atlas untrusted", {
        forward_origin: { type: "hidden_user", sender_user_name: "Anon", date: 1 },
    });
    await h.receive("/recall Atlas");
    const response = h.replies().slice(-1)[0];
    assert.match(response, /launch on Friday/);
    assert.doesNotMatch(response, /untrusted/);
});
test("pasted assessments cannot fetch or send content to a model before consent, errors never use fallback", async (t) => {
    const h = setup(t);
    h.tools.publicReads = true;
    Object.assign(h.co.cfg, {
        backend: "openai",
        openaiBase: "https://model.invalid/v1",
        openaiModel: "limited",
        fallback: "cli",
    });
    const model = t.mock.method(require("obsidian"), "requestUrl", async () => {
        throw Error("private error data");
    });
    await h.receive("/assess https://github.com/example/project claim: Faster than baseline");
    await h.tap(h.button("preview"));
    assert.match(h.replies().slice(-1)[0], /Faster than baseline/);
    assert.equal(model.mock.callCount(), 0);
    await h.tap(h.button("summarize"));
    assert.equal(model.mock.callCount(), 1);
    assert.doesNotMatch(h.replies().join(" "), /private error data/);
    assert.equal(h.writes.length + h.prompts.length, 0);
});

test("malformed opt-ins never activate sources or discard exclusions while retaining access", () => {
    for (const invalid of [{ journal: "false" }, { excluded: false }, { userId: 1 }]) {
        const stored = JSON.parse(
            JSON.stringify({
                allow_users: ["1"],
                privateTools: { userId: "1", journal: true, ...invalid },
            }),
        );
        assert.deepEqual(restoreSettings(stored).privateTools, restoreSettings(null).privateTools);
    }
});

test("ignored, redirected or revoked paths never reach the vault reader", async (t) => {
    const h = setup(t);
    h.tools.journal = false;
    const adapter = h.plugin.app.vault.adapter;
    for (const scenario of ["ignored", "redirected", "revoked", "unknown"]) {
        h.tools.agentDeck = scenario === "ignored" ? "Ignore/Test.json" : "Test.json";
        h.put(h.tools.agentDeck, JSON.stringify(sample("agentDeck")));
        if (scenario === "redirected")
            Object.assign(adapter, { getFullPath: () => join(process.cwd(), "Test.json") });
        if (scenario === "revoked")
            Object.assign(adapter, {
                getFullPath: (p: string) => {
                    h.telegram.queries.invalidate();
                    return join(process.cwd(), "test-vault", p);
                },
            });
        if (scenario === "unknown") {
            Object.assign(adapter, {
                getFullPath: (p: string) => join(process.cwd(), "test-vault", p),
            });
            Object.assign(h.plugin.app.metadataCache, { isUserIgnored: undefined });
        }
        await h.receive("/recall Unknown");
        assert.equal(h.reads.mock.callCount(), 0, scenario);
    }
});

test("a snapshot growing beyond the byte limit during read cannot supply evidence", async (t) => {
    const h = setup(t);
    h.tools.journal = false;
    h.tools.agentDeck = "Source.json";
    const file = h.put(
        "Source.json",
        JSON.stringify({ ...sample("agentDeck"), extra: "中".repeat(180000) }),
    );
    file.stat.size = 200;
    await h.receive("/recall Unknown");
    assert.match(h.replies()[0], /Unavailable/);
    assert.doesNotMatch(h.replies()[0], /Launch in June/);
});

test("URL-only assessments traverse the public transport with pinned DNS and no ambient auth", async (t) => {
    const h = setup(t);
    h.tools.publicReads = true;
    let address = "127.0.0.1";
    let body = "Example README";
    const calls: string[] = [];
    const { PassThrough } = require("node:stream") as typeof import("node:stream");
    const { EventEmitter } = require("node:events") as typeof import("node:events");
    const get = (
        url: string,
        opts: {
            agent: boolean;
            headers: Record<string, string>;
            lookup: (
                host: string,
                opts: object,
                cb: (error: Error | null, ip: string) => void,
            ) => void;
        },
        respond: (stream: unknown) => void,
    ) => {
        const req = new EventEmitter();
        calls.push(url);
        assert.equal(opts.agent, false);
        assert.deepEqual(Object.keys(opts.headers).sort(), ["Accept", "User-Agent"]);
        queueMicrotask(() =>
            opts.lookup("api.github.com", {}, (error, ip) => {
                if (error) return req.emit("error", error);
                assert.equal(ip, address);
                const response = Object.assign(new PassThrough(), { statusCode: 200, headers: {} });
                respond(response);
                response.end(body);
            }),
        );
        return req;
    };
    Object.assign(window, {
        require: (name: string) => {
            if (name === "buffer") return require("node:buffer");
            if (name === "https") return { get };
            if (name === "dns")
                return {
                    lookup: (_host: string, _opts: object, done: (err: null, ip: string) => void) =>
                        done(null, address),
                };
            throw Error("Unexpected module");
        },
    });
    const msg = "/assess https://github.com/example/manual";
    await h.receive(msg);
    assert.match(h.replies()[0], /No verified public text/);
    address = "140.82.112.4";
    await h.receive(msg);
    assert.match(h.replies()[1], /Example README/);
    body = "x".repeat(96 * 1024 + 1);
    await h.receive(msg);
    assert.match(h.replies()[2], /No verified public text/);
    assert.deepEqual(calls, Array(3).fill("https://api.github.com/repos/example/manual/readme"));
    assert.equal(h.writes.length + h.prompts.length, 0);
});

test("public transport allows TUN Fake-IP for allowlisted hosts and falls back on GitHub 403 while blocking private IPs", async (t) => {
    const h = setup(t);
    h.tools.publicReads = true;
    let address = "198.18.0.17";
    const calls: string[] = [];
    const { PassThrough } = require("node:stream") as typeof import("node:stream");
    const { EventEmitter } = require("node:events") as typeof import("node:events");
    const get = (
        url: string,
        opts: {
            agent: boolean;
            headers: Record<string, string>;
            lookup: (
                host: string,
                opts: object,
                cb: (error: Error | null, ip: string) => void,
            ) => void;
        },
        respond: (stream: unknown) => void,
    ) => {
        const req = new EventEmitter();
        calls.push(url);
        const host = new URL(url).hostname;
        assert.equal(opts.agent, false);
        assert.deepEqual(Object.keys(opts.headers).sort(), ["Accept", "User-Agent"]);
        queueMicrotask(() =>
            opts.lookup(host, {}, (error, ip) => {
                if (error) return req.emit("error", error);
                assert.equal(ip, address);
                const isRaw = url.startsWith("https://raw.githubusercontent.com/");
                const response = Object.assign(new PassThrough(), {
                    statusCode: isRaw ? 200 : 403,
                    headers: {},
                });
                respond(response);
                response.end(isRaw ? "Raw README via Fake-IP" : '{"message":"rate limit"}');
            }),
        );
        return req;
    };
    Object.assign(window, {
        require: (name: string) => {
            if (name === "buffer") return require("node:buffer");
            if (name === "https") return { get };
            if (name === "dns")
                return {
                    lookup: (_host: string, _opts: object, done: (err: null, ip: string) => void) =>
                        done(null, address),
                };
            throw Error("Unexpected module");
        },
    });
    const msg = "/assess https://github.com/example/manual";
    await h.receive(msg);
    assert.match(h.replies()[0], /Raw README via Fake-IP/);
    assert.deepEqual(calls, [
        "https://api.github.com/repos/example/manual/readme",
        "https://raw.githubusercontent.com/example/manual/HEAD/README.md",
    ]);
    for (const blocked of ["127.0.0.1", "192.168.1.1", "198.51.100.1"]) {
        address = blocked;
        await h.receive(msg);
        assert.match(h.replies()[h.replies().length - 1], /No verified public text/);
    }
    assert.equal(h.writes.length + h.prompts.length, 0);
});

test("bookmark preview and storage are literal even with list, timestamp and task routing enabled", async (t) => {
    const h = setup(t);
    Object.assign(h.plugin.settings, { as_list_items: true, stamp_time: true });
    const parse = t.mock.fn((text: string) => ({ blocks: [{ lines: [text] }] }));
    h.plugins["done-to-top"] = {
        core: { parse, normalizeKeyword: (s: string) => s, zoneOf: () => null },
    };
    for (const [input, expectedBody] of [
        ["~~~", "~~~"],
        ["text ~~~~~ and ``` more", "text ~~~~~ and ``` more"],
        ["https://example.com/post ~~~ and ```", "https://example.com/post\n~~~ and ```"],
        ["- DONE Atlas", "- DONE Atlas"],
        ["- #decision Atlas untrusted", "- #decision Atlas untrusted"],
    ]) {
        await h.receive("/assess " + input);
        await h.tap(h.button("save"));
        const preview = h.replies().slice(-1)[0];
        const lines = preview.split("\n");
        const opening = lines[0];
        const closing = lines[lines.length - 1];
        const body = lines.slice(1, -1).join("\n");
        assert.equal(body, expectedBody);
        assert.equal(opening, closing + "text");
        assert.ok(!body.includes(closing));
        await h.tap(h.button("confirm"));
        assert.ok(h.notes.get(h.day())?.includes(preview));
    }
    assert.equal(parse.mock.callCount(), 0);
    await h.receive("/recall Atlas");
    assert.doesNotMatch(h.replies().slice(-1)[0], /untrusted/);
});
test("bookmark confirmation cannot silently switch to another inbox", async (t) => {
    const h = setup(t);
    await h.receive("/assess example");
    await h.tap(h.button("save"));
    Object.assign(h.plugin.settings, { is_custom_file: true, custom_file_path: "Other.md" });
    await h.tap(h.button("confirm"));
    assert.deepEqual(h.writes, []);
});

test("weekly, Reed and pending routes isolate sources and never fall through to actions", async (t) => {
    const h = setup(t);
    h.tools.agentDeck = "Deck.json";
    h.tools.reed = "Reed.json";
    h.tools.pending = "Pending.json";
    const reed = sample("reed");
    const pending = sample("pending");
    h.put("Reed.json", JSON.stringify(reed));
    h.put(
        "Pending.json",
        JSON.stringify({ ...pending, items: [{ ...pending.items[0], state: "active" }] }),
    );
    h.put("Deck.json", JSON.stringify(sample("agentDeck")));
    await h.receive("/reviewweek Unknown");
    assert.equal(h.reads.mock.callCount(), 1);
    assert.match(h.replies()[0], /No verified matches/);
    await h.receive("/reed Unknown");
    assert.match(h.replies()[1], /Reed.json#e1/);
    assert.ok(h.replies()[1].includes(reed.refreshedAt));
    h.put("Reed.json", JSON.stringify({ ...reed, audience: "2" }));
    await h.receive("/reed Unknown");
    assert.match(h.replies()[2], /Unavailable/);
    await h.receive("/pending");
    assert.match(h.replies()[3], /No verified matches/);
    h.put("Pending.json", JSON.stringify(pending));
    await h.receive("/pending");
    assert.match(h.replies()[4], /Pending.json#e1/);
    assert.equal(h.calls.slice(-1)[0].payload.reply_markup, undefined);
    assert.equal(h.reads.mock.callCount(), 5);
    assert.equal(h.prompts.length + h.writes.length, 0);
});

test("applySettings invalidates pending private query tickets immediately", async (t) => {
    const h = setup(t);
    await h.receive("/assess example");
    const save = h.button("save");
    await h.plugin.applySettings((s) => {
        s.forward_tag = "#updated";
    });
    await h.tap(save);
    assert.equal(h.replies().length, 1);
    assert.equal(h.writes.length, 0);
});

test("assess empty usage mentions [@project ] syntax and over-4000 replies trim cleanly on line boundaries", async (t) => {
    const h = setup(t);
    await h.receive("/assess");
    assert.match(h.replies()[0], /\[@project \]/);
    const lines = Array.from({ length: 120 }, (_, i) => `item-${i}: ` + "word ".repeat(8)).join(
        "\n",
    );
    const trimmed = trimEvidenceText(lines);
    assert.ok(trimmed && trimmed.length <= 4000, `trimmed too long: ${trimmed?.length}`);
    assert.match(trimmed, /Remaining entries omitted/);
    assert.equal(trimEvidenceText("x".repeat(4001)), null);
    const queries = h.telegram.queries as unknown as {
        present: (
            ctx: unknown,
            text: string,
            result: unknown,
            actions: string[],
            valid: () => boolean,
        ) => Promise<void>;
    };
    const fakeCtx = { reply: (text: string) => h.bot.api.sendMessage(1, text) };
    await queries.present(fakeCtx, lines, {}, [], () => true);
    const sent = h.replies().slice(-1)[0];
    assert.ok(sent.length <= 4000);
    assert.match(sent, /Remaining entries omitted/);
    await queries.present(fakeCtx, "x".repeat(4001), {}, [], () => true);
    assert.match(h.replies().slice(-1)[0], /Too much evidence/);
});
