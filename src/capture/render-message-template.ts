import * as Mustache from "mustache";
import { getSenderName, getForwardOrigin } from "./message-origin";
import { toMarkdownV2 } from "./telegram-entities-to-markdown";
import type { MessageUpdate } from "../telegram/inbound-message";
import { moment } from "obsidian";
import type { TGInboxSettings } from "../settings/plugin-settings";
const DATE_FORMAT = "YYYY-MM-DD";
const TIME_FORMAT = "HH:mm";
export interface MessageData {
    message_id: number;
    origin_name?: string;
    origin_username?: string;
    text: string;
    date: string;
    time: string;
    name: string;
    username?: string;
    user_id: number;
    origin_link?: string;
    media?: string;
}

export function generateContentFromTemplate(
    msg: MessageUpdate,
    setting: TGInboxSettings,
    media = "",
): string {
    const data = { ...buildMsgData(msg, setting), media };
    return Mustache.render(setting.message_template, data);
}

// Telegram Desktop prefixes every message with a "Name, [date time]" line when
// several messages are copied at once; drop those header lines.
const COPY_HEADER_RE =
    /^[^\n[\]]{1,64}, \[(?:\d{4}年\d{1,2}月\d{1,2}日|\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4})\s+(?:(?:上午|下午)\s*)?\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AaPp][Mm])?\]:?[ \t]*(?:\n|$)/gm;

export function stripCopyHeaders(text: string): string {
    if (!text || !COPY_HEADER_RE.test(text)) return text;
    COPY_HEADER_RE.lastIndex = 0;
    return text
        .replace(COPY_HEADER_RE, "")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}

export function buildMsgData(msg: MessageUpdate, setting: TGInboxSettings): MessageData {
    const forwardOrigin = getForwardOrigin(msg);
    const msgDate = moment(msg.date * 1000);

    return {
        message_id: msg.message_id,
        text: stripCopyHeaders(toMarkdownV2(msg, setting)),
        date: msgDate.format(DATE_FORMAT),
        time: msgDate.format(TIME_FORMAT),
        name: getSenderName(msg),
        username: msg.chat.username,
        user_id: msg.from?.id ?? msg.chat.id,
        ...forwardOrigin,
    };
}
