import type { File } from "grammy/types";
const TG_API_FILE_URL = "https://api.telegram.org/file/bot";

export function getExt(path: string): string {
    return /\.([a-zA-Z0-9]{1,16})$/.exec(path)?.[1] ?? "bin";
}

export function getFileUrl(file: File, token: string): string {
    if (!file.file_path) throw new Error("Missing Telegram file path");
    return `${TG_API_FILE_URL}${token}/${file.file_path}`;
}
