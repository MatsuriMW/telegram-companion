import { type Vault, requestUrl, normalizePath } from "obsidian";
import { ensureFolder } from "../../capture/get-or-create-note";

async function pathTaken(vault: Vault, path: string): Promise<boolean> {
    if (vault.getAbstractFileByPath(path)) return true;
    try {
        return Boolean(await vault.adapter?.exists?.(path));
    } catch {
        return false;
    }
}

async function resolveUniqueFilename(vault: Vault, dir: string, filename: string): Promise<string> {
    const baseTarget = normalizePath(`${dir}/${filename}`);
    if (!(await pathTaken(vault, baseTarget))) return filename;
    const dot = filename.lastIndexOf(".");
    const stem = dot > 0 ? filename.slice(0, dot) : filename;
    const ext = dot > 0 ? filename.slice(dot) : "";
    for (let i = 2; i <= 99; i++) {
        const candidate = `${stem}-${i}${ext}`;
        if (!(await pathTaken(vault, normalizePath(`${dir}/${candidate}`)))) return candidate;
    }
    throw new Error("Attachment filename collision limit reached");
}

export async function saveAttachmentBytes(
    vault: Vault,
    data: ArrayBuffer,
    filename: string,
    folder: string,
): Promise<string> {
    if (!data?.byteLength) throw Error("Empty Telegram download");
    const dir = normalizePath(folder);
    if (dir && dir !== "/") await ensureFolder(vault, dir);
    const savedName = await resolveUniqueFilename(vault, dir, filename);
    await vault.createBinary(normalizePath(`${dir}/${savedName}`), data);
    return savedName;
}

export async function downloadAndSaveFile(
    vault: Vault,
    url: string,
    filename: string,
    folder: string,
): Promise<string> {
    const data = (await requestUrl(url)).arrayBuffer;
    return saveAttachmentBytes(vault, data, filename, folder);
}
