import { PrivateQueries } from "../commands/private-queries";
import { receiveAttachment } from "./receive-attachment";
import { receiveVoice } from "./receive-voice";
import { executeTextAction } from "./execute-text-action";
import { dispatchCallback } from "./dispatch-callback";
import { reportMessageFailure, executePostAction } from "../delivery/acknowledge-capture";
import { replyChannelMessage } from "../delivery/send-channel-message";
import { helpDocument, type CommandContext } from "../commands/command-menu";
import { commandSpec } from "../../commands/command-catalog";
import type { VaultWriter } from "../../capture/save-message";
import type { Bot } from "grammy";

export function registerUpdateRoutes(bot: Bot, vaultWriter: VaultWriter, plugin: CommandContext) {
    const { settings } = plugin;
    const queries = new PrivateQueries(plugin, vaultWriter);
    bot.command(["start", "help"], (ctx) => replyChannelMessage(ctx, helpDocument(plugin)));

    bot.command("todo", async (ctx) => {
        const text = String(ctx.match ?? "").trim();
        if (!text) {
            await ctx.reply(commandSpec("todo")?.emptyArgGuide?.() ?? "☑️ /todo <text>");
            return;
        }
        const task = `- [ ] ${text}`;
        try {
            await vaultWriter.insertMessageToVault(task, ctx.msg);
            await executePostAction(ctx, settings);
        } catch (err) {
            await reportMessageFailure(ctx, err);
        }
    });

    bot.on("callback_query:data", (ctx) =>
        ctx.callbackQuery.data.startsWith("pv|")
            ? queries
                  .callback(ctx, ctx.callbackQuery.data)
                  .catch((err) => reportMessageFailure(ctx, err))
            : dispatchCallback(ctx, plugin),
    );
    bot.on(["message:text", "channel_post:text"], (ctx) =>
        executeTextAction(ctx, plugin, vaultWriter, queries),
    );
    bot.on("message:voice", (ctx) => receiveVoice(ctx, plugin, vaultWriter, queries));
    bot.on(["message:media", "channel_post:media"], (ctx) =>
        receiveAttachment(ctx, settings, vaultWriter),
    );
    return queries;
}
