import assert from "node:assert/strict";
import { test } from "node:test";
import type { Context } from "grammy";
import {
    sanitizeTelegramHtml,
    splitTelegramHtml,
    stripTelegramHtml,
} from "../../src/platform/telegram-html";
import { replySafeHtml } from "../../src/telegram/delivery/send-safe-html";

test("sanitizeTelegramHtml escapes raw angle brackets and ampersands while keeping allowed tags", () => {
    assert.equal(
        sanitizeTelegramHtml("Array<T> and a < b & c"),
        "Array&lt;T&gt; and a &lt; b &amp; c",
    );
    assert.equal(sanitizeTelegramHtml("<b>hi</b> &amp; <i>ok</i>"), "<b>hi</b> &amp; <i>ok</i>");
    assert.equal(sanitizeTelegramHtml("```html\n**bold** <br>line\n```"), "<b>bold</b> \nline");
    assert.equal(sanitizeTelegramHtml("<code>2**8</code>"), "<code>2**8</code>");
});

test("sanitizeTelegramHtml balances unclosed tags, drops stray closes, and filters unsafe links", () => {
    assert.equal(sanitizeTelegramHtml("<b>hello"), "<b>hello</b>");
    assert.equal(sanitizeTelegramHtml("hello</b>world"), "helloworld");
    assert.equal(sanitizeTelegramHtml("<b><i>mix</b>"), "<b><i>mix</i></b>");
    assert.equal(
        sanitizeTelegramHtml(
            '<a href="https://example.com?a=1&b=2">ok</a> <a href="javascript:alert(1)">bad</a>',
        ),
        '<a href="https://example.com?a=1&amp;b=2">ok</a> bad',
    );
});

test("splitTelegramHtml splits over-limit HTML while keeping tags balanced across chunks", () => {
    const body = ("line of text ".repeat(20) + "\n\n").repeat(25);
    const html = `<b>${body}</b>`;
    const chunks = splitTelegramHtml(html, 1000);
    assert.ok(chunks.length > 1);
    for (const chunk of chunks) {
        assert.ok(chunk.length <= 1000, `chunk too long: ${chunk.length}`);
        assert.ok(chunk.startsWith("<b>"), `missing reopen tag: ${chunk.slice(0, 20)}`);
        assert.ok(chunk.endsWith("</b>"), `missing close tag: ${chunk.slice(-20)}`);
    }
    assert.equal(stripTelegramHtml(chunks.join("")), stripTelegramHtml(html));
});

test("replySafeHtml attaches reply_markup only to the last chunk and falls back to plain text on 400 parse errors", async (t) => {
    t.mock.method(console, "warn", () => {});
    const sent: { text: string; opts: Record<string, unknown> }[] = [];
    const ctx = {
        reply: async (text: string, opts: Record<string, unknown>) => {
            sent.push({ text, opts });
            if (sent.length === 1 && opts.parse_mode === "HTML") {
                throw Object.assign(new Error("Bad Request: can't parse entities"), {
                    error_code: 400,
                    description: "Bad Request: can't parse entities",
                });
            }
        },
    } as unknown as Context;
    const markup = { inline_keyboard: [[{ text: "Read", callback_data: "co|tts|1" }]] };
    const longHtml = "<b>" + "a".repeat(2500) + "\n\n" + "b".repeat(2500) + "</b>";
    await replySafeHtml(ctx, longHtml, { reply_markup: markup });
    assert.equal(sent.length, 3);
    assert.equal(sent[0].opts.parse_mode, "HTML");
    assert.equal(sent[0].opts.reply_markup, undefined);
    assert.equal(sent[1].opts.parse_mode, undefined);
    assert.equal(sent[1].opts.reply_markup, undefined);
    assert.equal(sent[2].opts.parse_mode, "HTML");
    assert.deepEqual(sent[2].opts.reply_markup, markup);
});

test("replySafeHtml does not retry or fall back on non-400 errors that mention entity", async () => {
    let calls = 0;
    const ctx = {
        reply: async () => {
            calls++;
            throw new Error("network reset while reading entity stream");
        },
    } as unknown as Context;
    await assert.rejects(() => replySafeHtml(ctx, "<b>ok</b>"), /entity stream/);
    assert.equal(calls, 1);
});
