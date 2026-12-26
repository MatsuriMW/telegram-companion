import * as Mustache from "mustache";
import { getSenderName, getForwardOrigin } from "./message-origin";
import type { MessageUpdate } from "../telegram/inbound-message";
import { moment } from "obsidian";
import type { TGInboxSettings } from "../settings/plugin-settings";
const DATE_FORMAT = "YYYY-MM-DD";
const PATH_TIME_FORMAT = "HH-mm";
const INVALID_FILENAME_CHARS = /[/\\[\]#^|:?*"<>]/g;
const REPLACEMENT_CHAR = "~";

export interface PathData {
    date: string;
    first_name: string;
    name: string;
    time: string;
    user_id: number;
    origin_name: string;
    message_id: number;
}

export function generatePath(msg: MessageUpdate, setting: TGInboxSettings): string {
    const data = sanitizePathData(buildPathData(msg));
    return Mustache.render(setting.custom_file_path, data);
}

function sanitizePathData(data: PathData): PathData {
    return {
        ...data,
        first_name: data.first_name.replace(INVALID_FILENAME_CHARS, REPLACEMENT_CHAR),
        name: data.name.replace(INVALID_FILENAME_CHARS, REPLACEMENT_CHAR),
        origin_name: data.origin_name.replace(INVALID_FILENAME_CHARS, REPLACEMENT_CHAR),
    };
}

export function buildPathData(msg: MessageUpdate): PathData {
    const msgDate = moment(msg.date * 1000);
    const forwardOrigin = getForwardOrigin(msg);

    return {
        date: msgDate.format(DATE_FORMAT),
        first_name: msg.from?.first_name ?? msg.chat.title!,
        name: getSenderName(msg),
        time: msgDate.format(PATH_TIME_FORMAT),
        user_id: msg.from?.id ?? msg.chat.id,
        origin_name: forwardOrigin?.origin_name ?? getSenderName(msg),
        message_id: msg.message_id,
    };
}
