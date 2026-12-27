import { test } from "node:test";
import assert from "node:assert/strict";
import {
    formatIdentityKey,
    isAllowlistedIdentity,
    isBoundPrivateIdentity,
    normalizeChannelId,
    parseIdentityKey,
} from "../../src/channels/channel-identity";

test("channel identity normalizes Telegram numeric and Feishu string IDs", () => {
    assert.equal(normalizeChannelId(12345), "12345");
    assert.equal(normalizeChannelId(" ou_abc "), "ou_abc");
    assert.equal(formatIdentityKey("feishu", "ou_abc"), "feishu:ou_abc");
    assert.deepEqual(parseIdentityKey("feishu:ou_abc"), { platform: "feishu", userId: "ou_abc" });
    assert.deepEqual(parseIdentityKey("12345"), { platform: "telegram", userId: "12345" });
    assert.equal(parseIdentityKey("   "), null);
});

test("allowlist and bound private checks enforce platform, chat type and exact ID match", () => {
    const tgDm = {
        platform: "telegram" as const,
        userId: "42",
        chatId: "42",
        chatType: "dm" as const,
    };
    const tgGroup = {
        platform: "telegram" as const,
        userId: "42",
        chatId: "-1001",
        chatType: "group" as const,
    };
    const fsDm = {
        platform: "feishu" as const,
        userId: "ou_owner",
        chatId: "ou_owner",
        chatType: "dm" as const,
    };

    assert.equal(isAllowlistedIdentity(tgDm, ["42"]), true);
    assert.equal(isAllowlistedIdentity(tgDm, ["telegram:42"]), true);
    assert.equal(isAllowlistedIdentity(fsDm, ["feishu:ou_owner"]), true);
    assert.equal(isAllowlistedIdentity(fsDm, ["ou_owner"]), false);
    assert.equal(isAllowlistedIdentity({ ...fsDm, displayName: "owner" }, ["owner"]), false);
    assert.equal(
        isAllowlistedIdentity({ ...fsDm, displayName: "feishu:ou_owner" }, ["feishu:spoof"]),
        false,
    );

    assert.equal(isBoundPrivateIdentity(tgDm, "42", ["42"], "telegram"), true);
    assert.equal(isBoundPrivateIdentity(tgGroup, "42", ["42"], "telegram"), false);
    assert.equal(isBoundPrivateIdentity(fsDm, "ou_owner", ["feishu:ou_owner"], "feishu"), true);
    assert.equal(isBoundPrivateIdentity(fsDm, "ou_owner", ["feishu:ou_owner"], "telegram"), false);
});
