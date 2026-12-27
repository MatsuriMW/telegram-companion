import { type Vault, requestUrl, normalizePath } from "obsidian";
import { ensureFolder } from "../../capture/get-or-create-note";

export async function downloadAndSaveFile(
    vault: Vault,
    url: string,
    filename: string,
    folder: string,
): Promise<void> {
    const data = (await requestUrl(url)).arrayBuffer;
    if (!data?.byteLength) throw Error("Empty Telegram download");
    const dir = normalizePath(folder);
    if (dir && dir !== "/") await ensureFolder(vault, dir);
    await vault.createBinary(normalizePath(`${dir}/${filename}`), data);
}
