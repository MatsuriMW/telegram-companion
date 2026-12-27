import assert from "node:assert/strict";
import { test } from "node:test";
import { join } from "node:path";
import type { App, TFile } from "obsidian";
import { inspectSnapshotHealth } from "../../src/settings/snapshot-health";
import { sample } from "../fixtures/authorized-snapshot";

function makeApp(files: Record<string, string>) {
    const root = join(process.cwd(), "test-vault");
    Object.assign(globalThis.window ?? {}, {
        require: (name: string) => {
            if (name === "fs/promises") return { realpath: async (p: string) => p };
            if (name === "path") return require("node:path");
            throw Error("Unexpected require");
        },
    });
    const map = new Map<string, { file: TFile; text: string }>();
    for (const [path, text] of Object.entries(files)) {
        map.set(path, {
            file: { path, stat: { size: Buffer.byteLength(text, "utf8") } } as TFile,
            text,
        });
    }
    return {
        vault: {
            getFileByPath: (p: string) => map.get(p)?.file ?? null,
            read: async (f: TFile) => map.get(f.path)?.text ?? "",
            adapter: { getBasePath: () => root, getFullPath: (p: string) => join(root, p) },
        },
        metadataCache: { isUserIgnored: () => false },
    } as unknown as App;
}

test("inspectSnapshotHealth reports empty, missing, expired, invalid and ok without leaking excerpts", async (t) => {
    const now = Date.parse("2026-06-02T04:00:00Z");
    const prev = globalThis.window;
    Object.assign(globalThis, { window: {} });
    t.after(() => {
        Object.assign(globalThis, { window: prev });
    });

    const valid = sample("agentDeck", now);
    const secretExcerpt = "SECRET_EXCERPT_TOKEN_DO_NOT_LEAK";
    valid.items[0].excerpt = secretExcerpt;
    const expired = {
        ...valid,
        refreshedAt: "2026-06-01T00:00:00Z",
        expiresAt: "2026-06-01T02:00:00Z",
    };
    const app = makeApp({
        "deck.json": JSON.stringify(valid),
        "expired.json": JSON.stringify(expired),
        "bad.json": "{not json",
        "wrong-user.json": JSON.stringify({ ...valid, audience: "999" }),
    });

    assert.deepEqual(await inspectSnapshotHealth(app, "", "agentDeck", "1", "", now), {
        state: "empty",
    });
    assert.deepEqual(await inspectSnapshotHealth(app, "nope.json", "agentDeck", "1", "", now), {
        state: "missing",
    });
    assert.deepEqual(await inspectSnapshotHealth(app, "expired.json", "agentDeck", "1", "", now), {
        state: "expired",
    });
    assert.deepEqual(await inspectSnapshotHealth(app, "bad.json", "agentDeck", "1", "", now), {
        state: "invalid",
    });
    assert.deepEqual(
        await inspectSnapshotHealth(app, "wrong-user.json", "agentDeck", "1", "", now),
        { state: "invalid" },
    );

    const ok = await inspectSnapshotHealth(app, "deck.json", "agentDeck", "1", "", now);
    assert.equal(ok.state, "ok");
    assert.equal(ok.count, 1);
    assert.ok((ok.minutesLeft ?? 0) > 0);
    assert.ok(!JSON.stringify(ok).includes(secretExcerpt));
});

test("inspectSnapshotHealth handles nowledge snapshots with questions", async (t) => {
    const now = Date.parse("2026-06-02T04:00:00Z");
    const prev = globalThis.window;
    Object.assign(globalThis, { window: {} });
    t.after(() => {
        Object.assign(globalThis, { window: prev });
    });

    const doc = sample("nowledge", now);
    const app = makeApp({
        "mem.json": JSON.stringify(doc),
        "empty-q.json": JSON.stringify({ ...doc, questions: [] }),
        "private-empty-q.json": JSON.stringify({ ...doc, private: true, questions: [] }),
        "bad-items-empty-q.json": JSON.stringify({ ...doc, items: "bad", questions: [] }),
    });
    const ok = await inspectSnapshotHealth(app, "mem.json", "nowledge", "1", "", now);
    assert.equal(ok.state, "ok");
    assert.equal(ok.count, 1);
    const emptyQ = await inspectSnapshotHealth(app, "empty-q.json", "nowledge", "1", "", now);
    assert.equal(emptyQ.state, "ok");
    assert.equal(emptyQ.count, 0);
    assert.deepEqual(
        await inspectSnapshotHealth(app, "private-empty-q.json", "nowledge", "1", "", now),
        { state: "invalid" },
    );
    assert.deepEqual(
        await inspectSnapshotHealth(app, "bad-items-empty-q.json", "nowledge", "1", "", now),
        { state: "invalid" },
    );
});
