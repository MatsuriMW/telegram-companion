import { normalizePath, type TAbstractFile, type TFile, type TFolder, type Vault } from "obsidian";

export function isVaultFolder(file: TAbstractFile | null): file is TFolder {
    return !!file && "children" in file && Array.isArray(file.children);
}

function isMarkdown(file: TAbstractFile): file is TFile {
    return "extension" in file && file.extension === "md";
}

export function markdownFiles(vault: Vault, path: string): TFile[] {
    if (!path.trim()) return [];
    const item = vault.getAbstractFileByPath(normalizePath(path));
    if (isVaultFolder(item))
        return item.children.filter(isMarkdown).sort((a, b) => a.name.localeCompare(b.name));
    return item && isMarkdown(item) ? [item] : [];
}
