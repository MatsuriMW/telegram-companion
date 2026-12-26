import assert from "node:assert/strict";
import { test } from "node:test";
import { companionHost } from "../support/companion-host";

test("each load registers the same commands and gives the host ownership of the clock", async (t) => {
    const { plugin } = companionHost(t);
    plugin.loadData = async () => null;
    const commands: string[] = [];
    const clocks: number[] = [];
    Object.assign(plugin, {
        addCommand: ({ id }: { id: string }) => commands.push(id),
        addSettingTab: () => {},
        registerInterval: (id: number) => clocks.push(id),
    });
    Object.assign(plugin.app, { workspace: { onLayoutReady: (cb: () => void) => cb() } });
    Object.assign(window, { setInterval: () => 42 });
    for (let load = 0; load < 2; load++) {
        await plugin.onload();
        assert.deepEqual(commands.splice(0), [
            "tg-inbox-getupdates",
            "tg-inbox-start",
            "tg-inbox-stop",
            "profile-create",
            "profile-update",
            "profile-digest",
        ]);
        assert.deepEqual(clocks.splice(0), [42]);
        assert.equal(plugin.settings.token, "");
        assert.equal(plugin.companion.cfg.chatIdleMin, 20);
        const voice = plugin.companion.voice;
        const id = voice.keepText("reply");
        assert.equal(voice.voiceText(id), "reply");
        plugin.onunload();
        assert.equal(voice.voiceText(id), undefined);
    }
});
