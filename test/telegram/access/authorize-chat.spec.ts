import { createRestrictToAllowedUsersMiddleware } from "../../../src/telegram/access/authorize-chat";
import { Pairing } from "../../../src/telegram/access/pair-owner";
import { defaultPluginSettings, type PluginSettings } from "../../../src/settings/plugin-settings";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Context } from "grammy";

function setup(allow: string[] = []) {
    const settings: PluginSettings = { ...defaultPluginSettings(), allow_users: [...allow] };
    const pairing = new Pairing();
    const code = pairing.renew();
    let saved = 0;
    const mw = createRestrictToAllowedUsersMiddleware(settings, undefined, {
        pairing,
        onPaired: () => void saved++,
    }).middleware();
    const send = async (text: string, userId = 42) => {
        const replies: string[] = [];
        let passed = false;
        const ctx = {
            chat: { id: 1000 + userId, type: "private" },
            from: { id: userId, username: "someone" },
            message: { text },
            reply: async (t: string) => void replies.push(t),
        } as unknown as Context;
        await mw(ctx, async () => {
            passed = true;
        });
        return { replies, passed };
    };
    return { settings, code, send, saved: () => saved };
}

describe("pairing middleware", () => {
    it("explains pairing when an unpaired bot gets /start", async () => {
        const { send, settings } = setup();
        const r = await send("/start");
        assert.equal(r.passed, false);
        assert.equal(r.replies.length, 1);
        assert.deepEqual(settings.allow_users, []);
    });

    it("pairs on the right code and does not file the code as a message", async () => {
        const { send, settings, code, saved } = setup();
        const r = await send(code);
        assert.equal(r.passed, false);
        assert.deepEqual(settings.allow_users, ["42"]);
        assert.equal(settings.owner_chat_id, 1042);
        assert.equal(saved(), 1);
        assert.equal((await send("hello")).passed, true);
    });

    it("says the code is wrong, and stays silent to others once someone is paired", async () => {
        const { send, code } = setup();
        const wrong = code === "000000" ? "111111" : "000000";
        assert.equal((await send(wrong)).replies.length, 1);
        await send(code);
        const stranger = await send(code, 7);
        assert.deepEqual(stranger, { replies: [], passed: false });
    });

    it("leaves an existing allowlist alone", async () => {
        const { send, settings, code } = setup(["me"]);
        const r = await send(code);
        assert.deepEqual(r, { replies: [], passed: false });
        assert.deepEqual(settings.allow_users, ["me"]);
    });
});

it("a failed pairing checkpoint revokes access and renews the code", async () => {
    const settings: PluginSettings = { ...defaultPluginSettings(), allow_users: [] };
    const pairing = new Pairing();
    const code = pairing.renew();
    const mw = createRestrictToAllowedUsersMiddleware(settings, undefined, {
        pairing,
        onPaired: async () => {
            throw Error("storage");
        },
    }).middleware();
    const replies: string[] = [];
    const ctx = {
        chat: { type: "private", id: 5 },
        from: { id: 5 },
        message: { text: code },
        reply: async (s: string) => replies.push(s),
    } as unknown as Context;
    await mw(ctx, async () => assert.fail("must not capture the code"));
    assert.deepEqual(settings.allow_users, []);
    assert.equal(settings.owner_chat_id, undefined);
    assert.ok(pairing.code);
    assert.match(replies[0], /Could not save/);
});
