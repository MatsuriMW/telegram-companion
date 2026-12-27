import assert from "node:assert/strict";
import { test, describe } from "node:test";
import { type PluginSettings, defaultPluginSettings } from "../../src/settings/plugin-settings";
import { generatePath } from "../../src/capture/render-note-path";
import { channel_post, channel_post_fw, msgFowardUser } from "../fixtures/telegram-messages";
const settings: PluginSettings = {
    ...defaultPluginSettings(),
    custom_file_path: "/Telegram/{{name}}-{{origin_name}}-{{user_id}}/{{date}}-{{time}}",
    disable_auto_reception: true,
};

describe("generatePath", () => {
    test("forward message", () => {
        const path = "/Telegram/Neko ✨-猫-12345/2021-07-21-14-00";

        assert.strictEqual(generatePath(msgFowardUser, settings), path);
    });

    test("channel_post", () => {
        const path = "/Telegram/📒-📒--1001234567890/2025-01-10-13-03";

        assert.strictEqual(generatePath(channel_post, settings), path);
    });

    test("channel_post_fw", () => {
        const path = "/Telegram/📒-Haha--1001234567890/2025-01-10-00-40";

        assert.strictEqual(generatePath(channel_post_fw, settings), path);
    });
});
