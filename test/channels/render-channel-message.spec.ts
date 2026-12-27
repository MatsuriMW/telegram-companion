import { test } from "node:test";
import assert from "node:assert/strict";
import {
    bulletList,
    divider,
    footnote,
    heading,
    paragraph,
    richMessage,
} from "../../src/channels/rich-message";
import {
    markdownToTelegramHtml,
    renderTelegramMessage,
} from "../../src/channels/render-telegram-message";
import { renderPlainMessage } from "../../src/channels/render-plain-message";
import { renderFeishuCard } from "../../src/channels/render-feishu-card";

test("markdownToTelegramHtml converts restricted Markdown and escapes unsafe HTML", () => {
    assert.equal(
        markdownToTelegramHtml("Hello **world** *soft* `a<b>` <script>x</script>"),
        "Hello <b>world</b> <i>soft</i> <code>a&lt;b&gt;</code> &lt;script&gt;x&lt;/script&gt;",
    );
});

test("same OutboundMessage renders cleanly to Telegram HTML, plain text, and Feishu Card 2.0", () => {
    const msg = richMessage(
        [
            heading("Project Brief", "📂"),
            paragraph("Status: **active**"),
            bulletList(["`/now` — schedule", "`/wait` — pending"], "Commands"),
            divider(),
            footnote("Read-only view"),
        ],
        { actions: [[{ label: "Open", actionId: "cb1", style: "primary" }]] },
    );

    const tg = renderTelegramMessage(msg.blocks);
    assert.match(tg, /📂 <b>Project Brief<\/b>/);
    assert.match(tg, /<b>active<\/b>/);
    assert.match(tg, /<code>\/now<\/code>/);
    assert.match(tg, /<i>Read-only view<\/i>/);

    const plain = renderPlainMessage(msg.blocks);
    assert.match(plain, /📂 Project Brief/);
    assert.match(plain, /Status: active/);
    assert.doesNotMatch(plain, /<b>|`/);

    const feishu = renderFeishuCard(msg);
    assert.equal(feishu.header?.title.content, "📂 Project Brief");
    assert.equal(feishu.elements[0].tag, "markdown");
    assert.equal(feishu.elements[0].content, "Status: **active**");
    assert.equal(
        feishu.elements.some((e) => e.tag === "hr"),
        true,
    );
    assert.equal(
        feishu.elements.some((e) => e.tag === "note"),
        true,
    );
    const action = feishu.elements.find((e) => e.tag === "action");
    assert.equal(action?.actions?.[0].value.actionId, "cb1");
    assert.equal(action?.actions?.[0].type, "primary");
});
