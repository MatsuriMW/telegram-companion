import assert from "node:assert/strict";
import { it, describe } from "node:test";
import { expandHomePath, buildCliEnv } from "../../src/platform/desktop-process-environment";

describe("buildCliEnv", () => {
    it("uses ';' and preserves Path casing on win32 without POSIX directories", () => {
        const res = buildCliEnv({
            platform: "win32",
            homedir: "C:\\Users\\Alice\\",
            env: {
                Path: "c:\\users\\alice\\.local\\bin;C:\\Windows\\System32",
                APPDATA: "C:\\Users\\Alice\\AppData\\Roaming",
            },
        });
        assert.ok("Path" in res);
        assert.ok(!("PATH" in res));
        assert.equal(
            res.Path,
            [
                "C:\\Users\\Alice\\.local\\bin",
                "C:\\Users\\Alice\\AppData\\Roaming\\npm",
                "C:\\Windows\\System32",
            ].join(";"),
        );
        for (const bad of ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"]) {
            assert.ok(!String(res.Path).includes(bad), `unexpected POSIX path ${bad}`);
        }
    });

    it("prepends POSIX dirs and deduplicates with ':' on darwin/linux", () => {
        const res = buildCliEnv({
            platform: "darwin",
            homedir: "/Users/alice/",
            env: { PATH: "/usr/bin:/custom/bin:/opt/homebrew/bin" },
        });
        assert.equal(
            res.PATH,
            [
                "/Users/alice/.local/bin",
                "/opt/homebrew/bin",
                "/usr/local/bin",
                "/usr/bin",
                "/bin",
                "/custom/bin",
            ].join(":"),
        );
    });
});

describe("expandHomePath", () => {
    it("expands ~ properly on win32", () => {
        assert.equal(expandHomePath("~", "C:\\Users\\Alice", "win32"), "C:\\Users\\Alice");
        assert.equal(
            expandHomePath("~/.local/bin/claude", "C:\\Users\\Alice", "win32"),
            "C:\\Users\\Alice\\.local\\bin\\claude",
        );
        assert.equal(
            expandHomePath("~\\.local\\bin\\claude.exe", "C:\\Users\\Alice\\", "win32"),
            "C:\\Users\\Alice\\.local\\bin\\claude.exe",
        );
        assert.equal(expandHomePath("~other/a", "C:\\Users\\Alice", "win32"), "~other/a");
        assert.equal(
            expandHomePath("C:\\bin\\claude.exe", "C:\\Users\\Alice", "win32"),
            "C:\\bin\\claude.exe",
        );
    });

    it("expands ~ properly on darwin", () => {
        assert.equal(expandHomePath("~", "/Users/alice", "darwin"), "/Users/alice");
        assert.equal(
            expandHomePath("~/.local/bin/claude", "/Users/alice", "darwin"),
            "/Users/alice/.local/bin/claude",
        );
        assert.equal(expandHomePath("~other/a", "/Users/alice", "darwin"), "~other/a");
    });
});
