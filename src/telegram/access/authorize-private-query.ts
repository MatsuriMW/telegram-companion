import type { Context } from "grammy";
import type { PluginSettings } from "../../settings/plugin-settings";
import { privateCommand } from "../../commands/private-command";

export function isPrivateRequest(ctx: Context) {
    return (
        !!privateCommand(ctx.message?.text ?? ctx.channelPost?.text ?? ctx.msg?.caption ?? "") ||
        ctx.callbackQuery?.data?.startsWith("pv|")
    );
}

export function authorizedPrivate(ctx: Context, settings: PluginSettings) {
    const id = settings.privateTools?.userId;
    const message = ctx.msg;
    return (
        !!id &&
        /^[1-9]\d*$/.test(id) &&
        Number.isSafeInteger(Number(id)) &&
        settings.allow_users.includes(id) &&
        ctx.chat?.type === "private" &&
        ctx.chat.id === Number(id) &&
        ctx.from?.id === ctx.chat.id &&
        !ctx.from.is_bot &&
        !!message &&
        !message.forward_origin &&
        !message.via_bot &&
        !message.sender_chat &&
        !message.is_automatic_forward
    );
}
