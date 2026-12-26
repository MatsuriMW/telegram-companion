import { moment } from "obsidian";
import type { File, Message } from "grammy/types";
import { getExt } from "./telegram-file-location";
export function generateFilename(msg: Message, file: File): string {
    const message_id = msg.message_id;
    const dateStr = moment(msg.date * 1000).format("YYYYMMDD");
    const extension = getExt(file.file_path || "");
    return `${dateStr}-${message_id}.${extension}`;
}
