import { sample } from "../fixtures/authorized-snapshot";
import assert from "node:assert/strict";
import { test } from "node:test";
import {
    decisionSearch,
    normalizeProjectKey,
    queryOf,
    showFindings,
    type Evidence,
} from "../../src/recall/decision-search";
import { journalDecisions } from "../../src/recall/journal-decisions";
import { allowedPath } from "../../src/platform/read-vault-source";
import { querySources } from "../../src/recall/query-sources";
import { decodeSnapshot } from "../../src/recall/authorized-snapshot";
import { PRIVATE_DEFAULTS } from "../../src/settings/private-tools";

const parse = (input: string) =>
    journalDecisions(input, "Daily/2026-05-01.md", "2026-05-01", "#quote");
const cases = [
    ["@Atlas search", "Use local search"],
    ["@Orbit 发布", "周五发布"],
    ["@Atlas2 style", "Keep the current style"],
    ["@River budget", "Reduce budget"],
    ["@设计 排版", "采用双栏排版"],
    ["@Studio video", "Record video first"],
    ["@Atlas store", "store in SQLite", "store in Markdown"],
    ["@Orbit 颜色", "颜色选蓝色", "颜色选绿色"],
    ["@Unknown launch"],
    ["@Atlas style"],
];
const notes = cases.flatMap(([q, ...answers]) => {
    const proj = q.split(" ")[0].replace(/^@/, "");
    return answers.map((a) => "- #决策 14:03 " + proj + " " + a);
});
const local = parse(notes.join("\r\n"));
const journal = async () => local;
test("ten gold queries cover six decisions, two conflicting pairs and two empty results", async () => {
    for (const [question, ...answers] of cases) {
        const proj = question.split(" ")[0].replace(/^@/, "");
        const result = await decisionSearch(queryOf(question), [
            { source: "journal", read: journal },
        ]);
        assert.deepEqual(
            result.hits.map((x) => x.excerpt),
            answers.map((a) => proj + " " + a),
            question,
        );
        for (const hit of result.hits) assert.match(hit.id, /\.md#L\d+$/);
        assert.equal(new Set(result.hits.map((h) => h.id)).size, answers.length);
    }
});
test("private, malformed, forwarded, quoted, generated and fenced decisions are not eligible", () => {
    const row = "- #decision 13:00 Atlas public";
    for (const head of [
        "private: true",
        "private: unknown",
        "tags: [private]",
        "exclude: true",
        "visibility: draft",
        "a: [",
    ]) {
        assert.deepEqual(parse("---\n" + head + "\n---\n" + row), []);
    }
    assert.deepEqual(parse("---\n" + row), []);
    const md = [
        "\uFEFF---",
        "private: false",
        "---",
        "  " + row,
        "> " + row,
        "~~~",
        row,
        "~~~",
        "<!-- agent-deck:section:logs:start -->",
        row,
        "<!-- agent-deck:section:logs:end -->",
        row + " #quote",
        row + " #private",
        row,
    ].join("\r\n");
    assert.deepEqual(
        parse(md).map((h) => h.id),
        ["Daily/2026-05-01.md#L14"],
    );
    for (const path of [
        "Private/day.md",
        "Daily/../secret.md",
        "./day.md",
        "C:\\notes.md",
        "/tmp/x.md",
        "Daily/secret/day.md",
        ".obsidian/x.md",
        "Daily/a.md",
    ])
        assert.equal(allowedPath(path, "Daily/secret, daily/a.md"), false);
});
test("bounded search deduplicates provenance and never forwards untrusted extra fields", async () => {
    const rows = Array.from({ length: 6 }, (_, i) => ({
        ...local[0],
        id: String(i),
        excerpt: "x".repeat(290),
        raw: "never forward",
    }));
    const result = await decisionSearch(queryOf("atlas"), [
        { source: "journal", read: async () => [rows[0], ...rows] },
        { source: "agentDeck", read: async () => rows.map((r) => ({ ...r, source: "agentDeck" })) },
    ]);
    assert.equal(result.hits.length, 5);
    assert.equal(result.hits.filter((h) => h.source === "journal").length, 3);
    assert.equal(new Set(result.hits.map((h) => h.id)).size, 5);
    assert.ok(
        result.hits.every((h) => h.excerpt.length === 240 && !Object.hasOwnProperty.call(h, "raw")),
    );
    const partial = await decisionSearch(
        queryOf("Atlas search"),
        [
            { source: "journal", read: journal },
            { source: "agentDeck", read: () => new Promise<Evidence[]>(() => {}) },
        ],
        5,
    );
    assert.equal(partial.hits.length, 1);
    assert.deepEqual(partial.gaps, ["agentDeck"]);
});
test("versioned readers require exact scope, permission, refresh and non-revoked state", () => {
    for (const feed of ["agentDeck", "nowledge", "reed", "pending"] as const) {
        const doc = sample(feed);
        const decode = (v: unknown) =>
            decodeSnapshot(
                JSON.stringify(v),
                feed,
                "snapshot.json",
                "1",
                queryOf("@unknown launch"),
            );
        for (const patch of [
            { version: 2 },
            { private: true },
            { excluded: "yes" },
            { revoked: true },
            { source: "other" },
            { audience: "2" },
            { expiresAt: "2025-01-01T00:00:00Z" },
            { refreshedAt: "2024-01-01T00:00:00Z" },
            { items: [{}, {}] },
            { items: [doc.items[0], doc.items[0]] },
        ])
            assert.throws(() => decode({ ...doc, ...patch }));
        for (const patch of [
            { visibility: "private" },
            { private: true },
            { private: "true" },
            { excluded: 1 },
            { excluded: null },
            { approved: false },
            { revoked: true },
            { state: "archived" },
            { expiresAt: "2015-01-01T00:00:00Z" },
        ])
            assert.deepEqual(decode({ ...doc, items: [{ ...doc.items[0], ...patch }] }), []);
        if (feed === "agentDeck") assert.throws(() => decode({ ...doc, hitIds: ["unrelated"] }));
        if (feed === "nowledge")
            assert.throws(() => decode({ ...doc, questions: ["Other question"] }));
        const item = decode(doc)[0];
        assert.match(item.id, /snapshot.json#e1 .*note-42/);
        if (feed === "pending" || feed === "reed") assert.ok(item.id.includes(doc.refreshedAt));
    }
});
test("each optional memory feed fills an authorized gap. Nowledge only runs for misses on selected questions", async () => {
    const calls: string[] = [];
    const load = async (source: string) => {
        calls.push(source);
        return JSON.stringify(sample(source));
    };
    const tools = { ...PRIVATE_DEFAULTS, userId: "1", journal: true };
    for (const feed of ["agentDeck", "nowledge"] as const) {
        for (const [question, ...answers] of cases) {
            const report = await querySources(
                "recall",
                queryOf(question),
                { ...tools, [feed]: "data.json" },
                journal,
                load,
            );
            if (question === "@Unknown launch") {
                assert.equal(report.hits[0].source, feed);
                assert.match(showFindings(report), /Launch in June/);
            } else assert.equal(report.hits.length, answers.length);
        }
    }
    assert.equal(calls.filter((n) => n === "nowledge").length, 2);
    const off = await querySources("recall", queryOf("@unknown launch"), tools, journal, load);
    assert.deepEqual(off, { hits: [], gaps: [] });
    assert.equal(calls.length, 12);
});

test("normalizeProjectKey matches spacing/hyphen/underscore variants without collapsing distinct names, and showFindings formats Agent Deck IDs cleanly", async () => {
    assert.equal(
        normalizeProjectKey("@telegram-companion"),
        normalizeProjectKey("Telegram Companion"),
    );
    assert.equal(
        normalizeProjectKey("telegram_companion"),
        normalizeProjectKey("telegram-companion"),
    );
    assert.notEqual(normalizeProjectKey("@Atlas"), normalizeProjectKey("@Atlas2"));

    const res = await decisionSearch(queryOf("@telegram-companion"), [
        {
            source: "agentDeck",
            read: async () => [
                {
                    source: "agentDeck",
                    id: "Agent Deck/记忆/Clean Note Title.md#mem_123",
                    date: "2026-12-27",
                    project: "Telegram Companion",
                    excerpt: "Confirmed preference note",
                },
            ],
        },
        {
            source: "journal",
            read: async () => [
                {
                    source: "journal",
                    id: "Daily/2026-12-27.md#L12",
                    date: "2026-12-27",
                    project: "telegram_companion",
                    excerpt: "Journal decision note",
                },
            ],
        },
    ]);
    assert.equal(res.hits.length, 2);
    const formatted = showFindings(res);
    assert.match(formatted, /Agent Deck · Clean Note Title\n/);
    assert.doesNotMatch(formatted, /#mem_123/);
    assert.match(formatted, /Daily\/2026-12-27\.md#L12/);
});
