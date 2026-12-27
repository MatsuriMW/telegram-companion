import { type Vault, normalizePath, type TFile } from "obsidian";
/** A note by its path (".md" added when missing), created along with its folders if it does not exist. */
export async function getOrCreateNote(vault: Vault, path: string): Promise<TFile> {
    let p = normalizePath(path);
    if (!p.endsWith(".md")) p += ".md";
    return vault.getFileByPath(p) ?? (await createTargetFile(vault, p));
}

async function createTargetFile(vault: Vault, filePath: string): Promise<TFile> {
    const dirPath = getDirPath(filePath);
    if (dirPath) {
        await ensureFolder(vault, dirPath);
    }

    try {
        const file = await vault.create(filePath, "");
        return file;
    } catch (e) {
        // The file may already exist on disk (e.g. the index hadn't caught up
        // when getFileByPath was consulted). Re-resolve it instead of dropping
        // the message.
        const existing = vault.getFileByPath(filePath);
        if (existing) {
            return existing;
        }
        throw e;
    }
}

export async function ensureFolder(vault: Vault, dirPath: string): Promise<void> {
    if (vault.getAbstractFileByPath(dirPath)) {
        return;
    }

    // The metadata index can lag the filesystem (notably during the startup
    // burst before the workspace is ready), so a folder that physically
    // exists may not resolve above. Check the adapter and treat an
    // "already exists" error as success so createFolder can't drop a message.
    try {
        if (await vault.adapter.exists(dirPath)) {
            return;
        }
        await vault.createFolder(dirPath);
    } catch (e) {
        if (e instanceof Error && /already exists/i.test(e.message)) {
            return;
        }
        throw e;
    }
}

function getDirPath(filePath: string): string {
    const lastSlashIndex = filePath.lastIndexOf("/");
    return lastSlashIndex === -1 ? "" : filePath.substring(0, lastSlashIndex);
}
