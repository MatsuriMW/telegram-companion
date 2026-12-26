import { test } from "node:test";
import assert from "node:assert/strict";
import { companionHost } from "../../support/companion-host";

test("download failure never echoes the authenticated file URL in replies or logs", async (t) => {
    const token = "fixture-only";
    const h = companionHost(t, { token, download_media: true });
    const output: string[] = [];
    for (const method of ["debug", "log", "error", "warn"] as const)
        t.mock.method(console, method, (...parts: unknown[]) => output.push(parts.join(" ")));
    await h.receive("", {
        text: undefined,
        photo: [{ file_id: "photo", file_unique_id: "id", width: 1, height: 1 }],
        caption: "saved",
    });
    const replies = h.calls
        .filter((c) => c.method === "sendMessage")
        .map((c) => String(c.payload.text));
    assert.match(replies.join(" "), /Failed to download/);
    assert.doesNotMatch([...replies, ...output].join(" "), /fixture-only|api\.telegram\.org/);
});
