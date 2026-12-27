import type TelegramCompanionPlugin from "./telegram-companion-plugin";
import { Notice } from "obsidian";
import { tr } from "../localization/select-interface-language";

export function registerObsidianCommands(plugin: TelegramCompanionPlugin) {
    plugin.addCommand({
        id: "tg-inbox-getupdates",
        name: tr("收一次消息", "Fetch messages once"),
        callback: () => plugin.fetchOnce(),
    });

    plugin.addCommand({
        id: "tg-inbox-start",
        name: tr("启动机器人", "Start the bot"),
        callback: () => plugin.startBot(),
    });

    plugin.addCommand({
        id: "tg-inbox-stop",
        name: tr("停止机器人", "Stop the bot"),
        callback: () => plugin.stopBot(),
    });

    plugin.addCommand({
        id: "profile-create",
        name: tr("陪伴档案：新建一份模板", "Profile note: create from template"),
        callback: async () => {
            const made = await plugin.companion.note.createProfile();
            const path = plugin.companion.cfg.profilePath;
            new Notice(
                made
                    ? tr(
                          `已新建 ${path}，打开它填上你自己的情况`,
                          `Created ${path}. Open it and fill in your own details`,
                      )
                    : tr(`${path} 已经有了`, `${path} already exists`),
            );
            await plugin.app.workspace.openLinkText(path, "", false);
        },
    });

    plugin.addCommand({
        id: "profile-update",
        name: tr(
            "陪伴档案：现在更新「近况」并发到 Telegram",
            "Profile note: update “Recently” now and send it to Telegram",
        ),
        callback: async () => {
            new Notice(
                tr(
                    "在更新陪伴档案（要一两分钟），好了会发到 Telegram",
                    "Updating the profile note (a minute or two); the result goes to Telegram",
                ),
            );
            const r = await plugin.companion.profile.profileUpdate({ manual: true });
            if (r.msg) new Notice(r.msg);
        },
    });

    plugin.addCommand({
        id: "profile-digest",
        name: tr(
            "陪伴档案：现在把对话里的新信息整理进去",
            "Profile note: add what came up in chat now",
        ),
        callback: async () => {
            const r = await plugin.companion.profile.digestChat({ force: true });
            new Notice(
                r.ok
                    ? r.noted
                        ? tr("整理好了，发到 Telegram 了", "Done; sent to Telegram")
                        : tr(
                              "这些话里没有要记的新信息",
                              "Nothing new worth noting in those messages",
                          )
                    : r.skipped
                      ? tr("没有还没整理的对话", "No chat left to go through")
                      : (r.msg ?? tr("没写成", "Not written")),
            );
        },
    });
}
