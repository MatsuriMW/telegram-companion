import assert from "node:assert/strict";
import { test } from "node:test";
import { readdirSync, readFileSync } from "node:fs";
import { buildSync } from "esbuild";

test("every settings stylesheet ships in the Obsidian bundle and uses an active plugin class", () => {
    const root = "src/settings",
        folder = root + "/styles";
    const entry = folder + "/plugin-settings.css";
    const result = buildSync({
        entryPoints: [entry],
        bundle: true,
        write: false,
        metafile: true,
        target: "es2018",
    });
    const text = result.outputFiles[0].text.replace(/\\/g, "/");
    const shipped = readFileSync("styles.css", "utf8").replace(/\r\n/g, "\n").replace(/\\/g, "/");
    assert.equal(text, shipped, "Run pnpm build after changing the settings styles.");
    assert.deepEqual(
        Object.keys(result.metafile.inputs)
            .map((p) => p.replace(/\\/g, "/"))
            .sort(),
        readdirSync(folder)
            .filter((f) => f.endsWith(".css"))
            .map((f) => folder + "/" + f)
            .sort(),
    );
    const controls = readdirSync(root, { recursive: true, encoding: "utf8" })
        .filter((f) => f.endsWith(".ts"))
        .map((f) => readFileSync(root + "/" + f, "utf8"))
        .join("\n");
    const used = new Set(controls.match(/\btg-companion-[a-z-]+/g));
    for (const name of text.match(/\btg-companion-[a-z-]+/g) ?? []) assert.ok(used.has(name), name);
    for (const selector of text.matchAll(/^([^\n{}]+)\s*\{/gm))
        assert.match(selector[1], /\.tg-companion-/);
});
