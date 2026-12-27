import { test } from "node:test";
import assert from "node:assert/strict";
import type { App } from "obsidian";
import {
    CHAT_BRIDGE_BUDGET,
    SUMMARY_BRIDGE_BUDGET,
    collectChatBridgeContext,
    collectSummaryBridgeContext,
} from "../../src/integrations/context-bridge";

function makeApp() {
    return {
        vault: {
            configDir: ".obsidian",
            adapter: {},
            getMarkdownFiles: () => [
                {
                    path: "Agent Deck/记忆/m-long.md",
                    name: "m-long.md",
                    basename: "m-long",
                    extension: "md",
                    stat: { size: 500 },
                },
            ],
            cachedRead: async () =>
                "---\nid: m-1\nkind: preference\nstatus: active\nverified: true\ndate: 2026-12-27\n---\n" +
                "Concise verified preference. ".repeat(20),
        },
        metadataCache: { isUserIgnored: () => false },
        plugins: {
            plugins: {
                "agent-deck": {
                    settings: { dataDir: "Agent Deck" },
                    api: {
                        version: 1,
                        getSnapshot: () => ({
                            usage: "今天 2h · 50k tok",
                            running: 1,
                            waiting: 2,
                            projectGroups: [{ name: "telegram-companion" }],
                        }),
                    },
                },
                "nautilus-spiral": {
                    core: {},
                    settings: {},
                    api: {
                        version: 1,
                        snapshot: async () => ({
                            main: { done: 2, total: 3 },
                            capacity: { available: 150, status: { label: "余裕" } },
                            doing: [{ label: "重构命令" }],
                        }),
                        getPomodoroSummary: () => ({
                            label: "写测试",
                            minutes: 25,
                            remainingMin: 12,
                            start: 0,
                            end: 0,
                            taskKey: "",
                            isIndependent: true,
                        }),
                    },
                },
            },
        },
    } as unknown as App;
}

test("context bridge respects individual toggles and strict character budgets", async () => {
    const app = makeApp();
    const off = await collectChatBridgeContext(
        app,
        {
            agentDeck: false,
            agentDeckScope: "all",
            agentDeckInChat: true,
            agentDeckInSummary: true,
            spiralInChat: false,
            spiralInSummary: false,
        },
        "hello",
    );
    assert.equal(off, "");

    const chatCtx = await collectChatBridgeContext(
        app,
        {
            agentDeck: true,
            agentDeckScope: "all",
            agentDeckInChat: true,
            agentDeckInSummary: true,
            spiralInChat: true,
            spiralInSummary: true,
        },
        "preference",
    );
    assert.ok(chatCtx.length > 0 && chatCtx.length <= CHAT_BRIDGE_BUDGET);
    assert.match(chatCtx, /螺旋日程/);
    assert.match(chatCtx, /番茄钟/);
    assert.match(chatCtx, /Agent Deck/);

    const sumCtx = await collectSummaryBridgeContext(
        app,
        {
            agentDeck: true,
            agentDeckScope: "all",
            agentDeckInChat: true,
            agentDeckInSummary: true,
            spiralInChat: true,
            spiralInSummary: true,
        },
        "- Finished bridge <!-- ad-pin -->",
    );
    assert.ok(sumCtx.length > 0 && sumCtx.length <= SUMMARY_BRIDGE_BUDGET);
    assert.match(sumCtx, /2\/3/);
    assert.match(sumCtx, /Finished bridge/);
});
