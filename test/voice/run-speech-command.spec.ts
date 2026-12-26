import assert from "node:assert/strict";
import { it, describe } from "node:test";
import { splitCommand } from "../../src/voice/run-speech-command";

describe("splitCommand", () => {
    it("splits on whitespace", () => {
        assert.deepEqual(splitCommand("  tts  -o {out} - "), ["tts", "-o", "{out}", "-"]);
    });

    it("keeps quoted parts together, including empty ones", () => {
        assert.deepEqual(splitCommand(`say --voice "温柔 女声" '' {text}`), [
            "say",
            "--voice",
            "温柔 女声",
            "",
            "{text}",
        ]);
    });
});
