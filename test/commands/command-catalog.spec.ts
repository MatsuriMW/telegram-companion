import { test } from "node:test";
import assert from "node:assert/strict";
import {
    DEFAULT_CHANNEL_CAPABILITIES,
    commandCatalog,
    visibleMenuCommands,
    type CommandAvailability,
} from "../../src/commands/command-catalog";
import { buildHelpDocument } from "../../src/commands/command-help-document";
import { renderTelegramMessage } from "../../src/channels/render-telegram-message";

const allOff: CommandAvailability = {
    companion: false,
    spiral: false,
    notify: false,
    agentDeck: false,
    voiceReady: false,
    privateBound: false,
    journalRecall: false,
    assess: false,
    hasExternalSnapshot: false,
    hasPendingSnapshot: false,
};

const allOn: CommandAvailability = {
    companion: true,
    spiral: true,
    notify: true,
    agentDeck: true,
    voiceReady: true,
    privateBound: true,
    journalRecall: true,
    assess: true,
    hasExternalSnapshot: true,
    hasPendingSnapshot: true,
};

test("command catalog dynamically trims by availability and channel capabilities", () => {
    const minimal = visibleMenuCommands(allOff, DEFAULT_CHANNEL_CAPABILITIES);
    assert.deepEqual(
        minimal.map((c) => c.command),
        ["todo", "help"],
    );

    const full = visibleMenuCommands(allOn, DEFAULT_CHANNEL_CAPABILITIES);
    assert.equal(full.length, 13);
    assert.ok(full.some((c) => c.command === "voice"));
    assert.ok(full.every((c) => /^[a-z0-9_]{1,32}$/.test(c.command)));
    assert.ok(full.every((c) => c.description.length > 0 && c.description.length <= 64));

    const feishuNoVoice = visibleMenuCommands(allOn, {
        ...DEFAULT_CHANNEL_CAPABILITIES,
        voiceOutput: false,
    });
    assert.equal(feishuNoVoice.length, 12);
    assert.ok(!feishuNoVoice.some((c) => c.command === "voice"));
});

test("command catalog has unique names and builds grouped help document", () => {
    const catalog = commandCatalog();
    assert.equal(new Set(catalog.map((c) => c.command)).size, catalog.length);

    const doc = buildHelpDocument({
        availability: allOn,
        capabilities: DEFAULT_CHANNEL_CAPABILITIES,
    });
    const html = renderTelegramMessage(doc.blocks);
    assert.match(html, /Now &amp; Capture/);
    assert.match(html, /Projects &amp; Memory/);
    assert.match(html, /Chat &amp; Review/);
    assert.match(html, /Profile &amp; Setup/);
    assert.match(html, /\/brief/);
    assert.match(html, /\/wait/);
});
