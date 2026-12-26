import assert from "node:assert/strict";
import { test, describe } from "node:test";
import { buildPathData, type PathData } from "../../src/capture/render-note-path";
import { channel_post_fw, channel_post, msgFowardUser, msg } from "../fixtures/telegram-messages";
describe("generatePath", () => {
    test("normal message", () => {
        const data: PathData = {
            date: "2021-07-21",
            first_name: "Neko",
            name: "Neko ✨",
            time: "14-00",
            user_id: 12345,
            origin_name: "Neko ✨",
            message_id: 1234,
        };

        assert.deepStrictEqual(buildPathData(msg), data);
    });

    test("forward message", () => {
        const data: PathData = {
            date: "2021-07-21",
            first_name: "Neko",
            name: "Neko ✨",
            time: "14-00",
            user_id: 12345,
            origin_name: "猫",
            message_id: 1234,
        };

        assert.deepStrictEqual(buildPathData(msgFowardUser), data);
    });

    test("channel post", () => {
        const data: PathData = {
            date: "2025-01-10",
            first_name: "📒",
            name: "📒",
            time: "13-03",
            user_id: -1001234567890,
            origin_name: "📒",
            message_id: 263,
        };
        assert.deepStrictEqual(buildPathData(channel_post), data);
    });

    test("channel post forward", () => {
        const data: PathData = {
            date: "2025-01-10",
            first_name: "📒",
            name: "📒",
            time: "00-40",
            user_id: -1001234567890,
            origin_name: "Haha",
            message_id: 259,
        };
        assert.deepStrictEqual(buildPathData(channel_post_fw), data);
    });
});
