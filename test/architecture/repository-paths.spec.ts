import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { posix } from "node:path";

const ambiguous = new Set([
    "bot",
    "companion",
    "utils",
    "common",
    "misc",
    "index",
    "types",
    "type",
    "handlers",
    "io",
    "file",
    "main",
    "node",
    "msgs",
]);
function problems(paths: string[]) {
    const seen = new Map<string, string>();
    const errors: string[] = [];
    for (const raw of paths) {
        const path = posix.normalize(raw.replace(/\\/g, "/"));
        const key = path.toLowerCase();
        if (seen.has(key)) errors.push("collision " + seen.get(key) + " / " + path);
        seen.set(key, path);
        const stem = path.replace(/(?:\.spec)?\.ts$/, "").replace(/\.(?:cjs|css)$/, "");
        if (
            stem === path ||
            (path.endsWith(".css") && !path.startsWith("src/settings/styles/")) ||
            (path.endsWith(".cjs") && !/^test\/support\/[a-z-]+-obsidian-host\.cjs$/.test(path)) ||
            stem
                .split("/")
                .some(
                    (part) => ambiguous.has(part) || !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(part),
                )
        )
            errors.push("name " + path);
    }
    return errors;
}
test("migrated files use descriptive lowercase paths", () => {
    const paths = ["src", "test"].flatMap((root) =>
        readdirSync(root, { recursive: true, withFileTypes: true })
            .filter((e) => e.isFile())
            .map((e) => posix.join(e.parentPath.replace(/\\/g, "/"), e.name)),
    );
    assert.deepEqual(problems(paths), []);
});
test("path checks reject ambiguous names, mixed case and collisions on either separator", () => {
    assert.deepEqual(
        problems(["src\\journal\\journal-day.ts", "test/journal/journal-day.spec.ts"]),
        [],
    );
    for (const path of [
        "src/utils/file.ts",
        "src\\chat\\types.ts",
        "src/chat/doIt.ts",
        "src/chat/entry.js",
    ])
        assert.ok(problems([path]).length);
    assert.ok(
        problems(["src/chat/reply.ts", "src\\Chat\\Reply.ts"]).some((s) =>
            s.startsWith("collision"),
        ),
    );
});
