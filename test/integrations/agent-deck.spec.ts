import { test } from "node:test";
import assert from "node:assert/strict";
import type { App, TFile } from "obsidian";
import { readAgentDeckMemories } from "../../src/integrations/agent-deck/read-agent-deck-memories";
import {
    extractPinnedConclusions,
    readAgentDeckHandoffs,
} from "../../src/integrations/agent-deck/read-agent-deck-handoffs";
import { readAgentDeckQuestions } from "../../src/integrations/agent-deck/agent-deck-plugin";

function makeMockApp(
    files: Record<string, string>,
    opts?: {
        ignored?: string[];
        excludedDirs?: string[];
        delegateExcludedDirs?: string[];
        memoryDir?: string;
        sharedMemoryDir?: string;
    },
) {
    const basePath = "/mock/vault";
    const tfiles: TFile[] = Object.entries(files).map(([path, content]) => ({
        path,
        name: path.split("/").pop() ?? path,
        basename: (path.split("/").pop() ?? path).replace(/\.md$/, ""),
        extension: "md",
        stat: { size: content.length },
    })) as TFile[];
    const ignored = new Set(opts?.ignored ?? []);
    const assertVaultPath = (vaultPath: unknown) => {
        if (typeof vaultPath !== "string" || !vaultPath) {
            throw new TypeError(
                `The "path" argument must be of type string. Received ${typeof vaultPath}`,
            );
        }
    };
    return {
        vault: {
            configDir: ".obsidian",
            adapter: {
                getBasePath: () => basePath,
            },
            getMarkdownFiles: () => tfiles,
            cachedRead: async (file: TFile) => files[file.path] ?? "",
        },
        metadataCache: {
            isUserIgnored: (p: string) => ignored.has(p),
        },
        plugins: {
            plugins: {
                "agent-deck": {
                    settings: {
                        dataDir: "Agent Deck",
                        ...(opts?.delegateExcludedDirs
                            ? { delegate: { excludedDirs: opts.delegateExcludedDirs } }
                            : {}),
                    },
                    api: {
                        version: 1,
                        contextCore: {
                            memoryDirOf: (vaultPath: unknown) => {
                                assertVaultPath(vaultPath);
                                return opts?.memoryDir
                                    ? `${vaultPath}/${opts.memoryDir}`
                                    : `${vaultPath}/Agent Deck/记忆`;
                            },
                            sharedMemoryDirOf: (vaultPath: unknown) => {
                                assertVaultPath(vaultPath);
                                return opts?.sharedMemoryDir
                                    ? `${vaultPath}/${opts.sharedMemoryDir}`
                                    : `${vaultPath}/Agent Deck/共享记忆`;
                            },
                            excludedDirsOf: (vaultPath: unknown) => {
                                assertVaultPath(vaultPath);
                                return opts?.excludedDirs ?? [];
                            },
                        },
                    },
                },
            },
        },
    } as unknown as App;
}

test("readAgentDeckMemories isolates private, excluded, proposed and inactive memories", async () => {
    const app = makeMockApp(
        {
            "Agent Deck/记忆/m-ok.md":
                "---\nid: m-1\nkind: preference\nproject: Atlas\nstatus: active\nverified: true\ndate: 2026-12-20\n---\nPrefer local Markdown as SSOT.",
            "Agent Deck/共享记忆/m-shared.md":
                "---\nid: m-2\nkind: fact\nproject: Atlas\nstatus: active\ndate: 2026-12-21\n---\nShared release checklist.",
            "Agent Deck/记忆/m-private.md":
                "---\nid: m-3\nprivate: true\nstatus: active\n---\nTop secret value.",
            "Agent Deck/记忆/m-proposed.md":
                "---\nid: m-4\nstatus: proposed\n---\nUnreviewed secret proposal.",
            "Agent Deck/记忆/m-archived.md": "---\nid: m-5\nstatus: archived\n---\nOld note.",
            "Agent Deck/记忆/skip/m-excl.md":
                "---\nid: m-6\nstatus: active\n---\nExcluded dir note.",
            "Agent Deck/记忆/m-ignored.md": "---\nid: m-7\nstatus: active\n---\nHost ignored note.",
        },
        { ignored: ["Agent Deck/记忆/m-ignored.md"], excludedDirs: ["Agent Deck/记忆/skip"] },
    );

    const all = await readAgentDeckMemories(app, { scope: "all", project: "Atlas" });
    assert.equal(all.proposedCount, 1);
    assert.deepEqual(
        all.hits.map((h) => h.id),
        ["m-1", "m-2"],
    );
    assert.doesNotMatch(
        JSON.stringify(all),
        /secret|Unreviewed|Old note|Excluded dir|Host ignored/,
    );

    const sharedOnly = await readAgentDeckMemories(app, { scope: "shared", project: "Atlas" });
    assert.deepEqual(
        sharedOnly.hits.map((h) => h.id),
        ["m-2"],
    );
});

test("readAgentDeckMemories normalizes absolute memoryDirOf and honors delegate.excludedDirs", async () => {
    const app = makeMockApp(
        {
            "CustomMem/m-keep.md":
                "---\nid: m-keep\nkind: fact\nproject: Atlas\nstatus: active\n---\nVisible note.",
            "CustomMem/secret/m-skip.md":
                "---\nid: m-skip\nkind: fact\nproject: Atlas\nstatus: active\n---\nShould stay excluded.",
            "CustomMem/fallback/m-skip2.md":
                "---\nid: m-skip2\nkind: fact\nproject: Atlas\nstatus: active\n---\nDelegate excluded note.",
        },
        {
            memoryDir: "CustomMem",
            excludedDirs: ["CustomMem/secret"],
            delegateExcludedDirs: ["CustomMem/fallback"],
        },
    );
    const res = await readAgentDeckMemories(app, { scope: "all", project: "Atlas" });
    assert.deepEqual(
        res.hits.map((h) => h.id),
        ["m-keep"],
    );
});

test("readAgentDeckHandoffs extracts constraints, rejected approaches and next steps", async () => {
    const app = makeMockApp({
        "Agent Deck/流转/交接/atlas-handoff.md": [
            "---",
            "project: Atlas",
            "date: 2026-12-26",
            "---",
            "- **硬约束**：Do not touch schema v1",
            "- **已否定方案**：Skip polling loop rewrite",
            "- **待办**：Run full verify loop",
        ].join("\n"),
    });
    const rows = await readAgentDeckHandoffs(app, { project: "Atlas" });
    assert.equal(rows.length, 1);
    assert.deepEqual(rows[0].constraints, ["Do not touch schema v1"]);
    assert.deepEqual(rows[0].rejectedApproaches, ["Skip polling loop rewrite"]);
    assert.deepEqual(rows[0].next, ["Run full verify loop"]);
});

test("extractPinnedConclusions keeps only non-fenced ad-pin lines", () => {
    const md = [
        "- Key decision A <!-- ad-pin -->",
        "```md",
        "- Code sample <!-- ad-pin -->",
        "```",
        "- Key decision B <!-- ad-pin -->",
    ].join("\n");
    assert.deepEqual(extractPinnedConclusions(md), ["Key decision A", "Key decision B"]);
});

test("readAgentDeckQuestions fails closed for missing path and filters excluded/ignored paths", () => {
    const app = makeMockApp({}, { excludedDirs: ["Private"], ignored: ["Daily/ignored.md"] });
    const ad = (
        app as unknown as { plugins: { plugins: Record<string, { api: Record<string, unknown> }> } }
    ).plugins.plugins["agent-deck"];
    ad.api.getRecentQuestions = () => [
        { text: "Pathless entry" },
        { text: "Excluded entry", path: "Private/note.md" },
        { text: "Ignored entry", path: "Daily/ignored.md" },
        { text: "Allowed entry", path: "Daily/ok.md" },
    ];
    assert.deepEqual(
        readAgentDeckQuestions(app).map((q) => q.text),
        ["Allowed entry"],
    );
});
