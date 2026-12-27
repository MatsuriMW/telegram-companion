import { test } from "node:test";
import assert from "node:assert/strict";
import { companionHost } from "../support/companion-host";
import { buildNowResponse } from "../../src/dispatch/build-now-response";
import { buildReviewResponse } from "../../src/dispatch/build-review-response";
import { buildMeResponse } from "../../src/dispatch/build-me-response";
import { buildWaitResponse } from "../../src/dispatch/build-wait-response";
import {
    buildBriefResponse,
    listActiveBriefProjects,
} from "../../src/dispatch/build-brief-response";
import { renderFeishuCard } from "../../src/channels/render-feishu-card";
import { renderTelegramMessage } from "../../src/channels/render-telegram-message";

test("platform-agnostic response builders emit OutboundMessage usable by both Telegram and Feishu", async (t) => {
    const h = companionHost(t);
    h.plugin.settings.contextBridge.agentDeck = true;
    h.plugins["agent-deck"] = {
        settings: { dataDir: "Agent Deck" },
        api: {
            version: 1,
            getSnapshot: () => ({
                usage: "Today 1h · 20k tok",
                running: 1,
                waiting: 1,
                projectGroups: [{ name: "Atlas", running: 1, waiting: 1 }],
                sessions: [{ project: "Atlas", title: "Fix parser", state: "wait", ago: "3m" }],
            }),
            getRecentQuestions: () => [
                {
                    project: "Atlas",
                    text: "Should we split modules?",
                    path: "Daily/2026-12-27.md",
                },
            ],
        },
    };
    h.plugins["nautilus-spiral"] = {
        core: {},
        settings: {},
        api: {
            version: 1,
            snapshot: async () => ({
                main: { done: 1, total: 2, history: [{ date: "2026-12-27", done: 1, total: 2 }] },
                capacity: { available: 90, status: { label: "OK" } },
                overflow: [{ label: "Ship docs" }],
                suspended: [],
            }),
            getPomodoroSummary: () => ({
                label: "Refactor",
                minutes: 25,
                remainingMin: 10,
                start: 0,
                end: 0,
                taskKey: "",
                isIndependent: true,
            }),
        },
    };

    const now = await buildNowResponse(h.plugin.app, { showAgentDeck: true });
    assert.match(renderTelegramMessage(now.message.blocks), /Live agents|此刻 Agent/);
    assert.equal(renderFeishuCard(now.message).elements.length > 0, true);

    const review = await buildReviewResponse(h.plugin, "Atlas", true);
    assert.match(renderTelegramMessage(review.blocks), /Atlas/);
    assert.ok(renderFeishuCard(review).header?.title.content.includes("Atlas"));

    const me = await buildMeResponse(h.plugin, true);
    assert.equal(me.actions?.flat().length, 4);
    assert.equal(renderFeishuCard(me).elements.filter((e) => e.tag === "action").length, 2);

    const wait = await buildWaitResponse(
        h.plugin.app,
        { agentDeckEnabled: true, hasPendingSnapshot: false },
        { hits: [], gaps: [] },
        () => true,
    );
    assert.match(wait.text, /Fix parser/);
    assert.match(wait.text, /Ship docs/);

    assert.deepEqual(listActiveBriefProjects(h.plugin.app, true), ["Atlas"]);
    const brief = await buildBriefResponse(
        h.plugin.app,
        "Atlas",
        { agentDeckEnabled: true, excluded: "" },
        { hits: [], gaps: [] },
    );
    assert.match(brief, /Fix parser/);
    assert.match(brief, /Should we split modules\?/);
});

test("buildNowResponse omits duplicate deck usage when Spiral telegramReport is present and buildReviewResponse formats real Spiral reviewData", async (t) => {
    const h = companionHost(t);
    h.plugin.settings.contextBridge.agentDeck = true;
    h.plugins["agent-deck"] = {
        settings: { dataDir: "Agent Deck" },
        api: {
            version: 1,
            getSnapshot: () => ({
                usage: "DUP_USAGE_LINE_123",
                running: 2,
                waiting: 1,
                projectGroups: [{ name: "Atlas", running: 2, waiting: 1 }],
            }),
            getRecentQuestions: () => [],
        },
    };
    h.plugins["nautilus-spiral"] = {
        core: {},
        settings: {},
        telegramReport: async () => "<b>Spiral report</b>\nUsage summary already here",
        reviewData: () => ({ n: 8, days: 14, ratio: 1.25, over: 3, under: 1 }),
        api: {
            version: 1,
            snapshot: async () => ({
                main: { done: 0, total: 0, history: [] },
                capacity: { available: 120 },
            }),
        },
    };

    const now = await buildNowResponse(h.plugin.app, { showAgentDeck: true });
    const nowText = renderTelegramMessage(now.message.blocks);
    assert.doesNotMatch(nowText, /DUP_USAGE_LINE_123/);
    assert.match(nowText, /Atlas/);
    assert.match(nowText, /2.*1/);

    const review = await buildReviewResponse(h.plugin, "", false);
    const reviewText = renderTelegramMessage(review.blocks);
    assert.match(reviewText, /125%/);
    assert.match(reviewText, /14/);
    assert.match(reviewText, /8/);
});

test("command responses polish footers, standalone grouping, duplicate wait rows, brief empty states and weekly review", async (t) => {
    const h = companionHost(t);
    h.plugin.settings.contextBridge.agentDeck = true;
    h.plugins["agent-deck"] = {
        settings: { dataDir: "Agent Deck" },
        api: {
            version: 1,
            getSnapshot: () => ({
                usage: "Today 2h · 50k tok",
                stats: [{ label: "较 7 日均", value: "-25%" }],
                running: 1,
                waiting: 2,
                projectGroups: [
                    { id: "atlas", name: "Atlas", running: 1, waiting: 0, sessions: [] },
                    {
                        id: "__standalone__",
                        name: "独立会话",
                        running: 0,
                        waiting: 2,
                        sessions: [
                            { sid: "s1", project: "T" },
                            { sid: "s2", project: "T" },
                        ],
                    },
                ],
                sessions: [
                    {
                        sid: "s1",
                        project: "T",
                        title: "Long parallel analysis session title that definitely exceeds sixty-four characters in total length",
                        state: "wait",
                        stateLabel: "Waiting",
                        ago: "5m",
                    },
                    {
                        sid: "s2",
                        project: "T",
                        title: "Long parallel analysis session title that definitely exceeds sixty-four characters in total length",
                        state: "wait",
                        stateLabel: "Waiting",
                        ago: "8m",
                    },
                    {
                        sid: "s3",
                        project: "Atlas",
                        title: "Ship refactor",
                        state: "run",
                        stateLabel: "Running",
                        ago: "now",
                    },
                ],
            }),
            getRecentQuestions: () => [],
        },
    };
    h.plugins["nautilus-spiral"] = {
        core: {},
        settings: {},
        telegramReport: async () => "<b>Spiral report</b>\n\n<i>💬 Reply ? anytime</i>",
        computePeriodReview: async () => ({
            label: "12/21–12/27 (2026-W52)",
            daysCount: 7,
            activeDays: 7,
            fulfillment: { plannedTotal: 2, plannedDone: 1, unplannedDone: 9, stalledCount: 1 },
            timeBudget: { tasks: 120, aiWall: 240, aiAgent: 480 },
            humanAi: {
                aiWallTotal: 240,
                aiAgentTotal: 480,
                leverageRatio: 2.2,
                aiTokensTotal: 2_500_000,
            },
        }),
        api: { version: 1, snapshot: async () => ({ main: { done: 0, total: 0 } }) },
    };

    const now = await buildNowResponse(h.plugin.app, { showAgentDeck: true });
    const nowText = renderTelegramMessage(now.message.blocks);
    assert.ok(
        nowText.indexOf("🤖") < nowText.indexOf("💬"),
        "trailing 💬 tip must move below live agents section",
    );

    const waitOn = await buildWaitResponse(
        h.plugin.app,
        { agentDeckEnabled: true, hasPendingSnapshot: false },
        { hits: [], gaps: [] },
        () => true,
    );
    assert.doesNotMatch(waitOn.text, /\[T\]/);
    assert.match(waitOn.text, /×2/);
    assert.match(waitOn.text, /…/);

    const waitOff = await buildWaitResponse(
        h.plugin.app,
        { agentDeckEnabled: false, hasPendingSnapshot: false },
        { hits: [], gaps: [] },
        () => true,
    );
    assert.match(waitOff.text, /Agent Deck/);

    assert.deepEqual(listActiveBriefProjects(h.plugin.app, true), ["Atlas"]);
    const brief = await buildBriefResponse(
        h.plugin.app,
        "Atlas",
        { agentDeckEnabled: true, excluded: "" },
        { hits: [], gaps: [] },
    );
    assert.match(brief, /Ship refactor/);
    assert.match(brief, /No confirmed memories|暂无归属该项目的已确认记忆/);

    const review = await buildReviewResponse(h.plugin, "", true);
    const reviewText = renderTelegramMessage(review.blocks);
    assert.match(reviewText, /12\/21–12\/27/);
    assert.match(reviewText, /7\/7/);
    assert.match(reviewText, /2\.2x/);
    assert.match(reviewText, /2\.5M tok/);
    assert.match(reviewText, /-25%/);
    assert.doesNotMatch(reviewText, /独立会话/);
});
