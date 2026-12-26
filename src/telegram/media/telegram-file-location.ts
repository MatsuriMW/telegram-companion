import type { File } from "grammy/types";
const TG_API_FILE_URL = "https://api.telegram.org/file/bot";

export function getExt(path: string): string | undefined {
    return path.split(".").pop();
}

export function getFileUrl(file: File, token: string): string {
    return `${TG_API_FILE_URL}${token}/${file.file_path}`;
}
