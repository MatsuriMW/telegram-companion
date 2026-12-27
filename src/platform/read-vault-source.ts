import type { App, TFile } from "obsidian";
import { nodeRequire } from "./desktop-process-environment";

export function allowedPath(path: string, excluded: string) {
    const name = path.toLowerCase();
    if (
        !name ||
        name.length > 154 ||
        /[:\\#?\p{Cc}]/u.test(name) ||
        name
            .split("/")
            .some(
                (part) =>
                    !part || part.startsWith(".") || /^(?:private|excluded?|私有|隐私)$/.test(part),
            )
    )
        return false;
    return !excluded
        .toLowerCase()
        .split(/[,，\n]/)
        .map((p) => p.trim().replace(/\\/g, "/").replace(/\/+$/, ""))
        .some((p) => p && (name === p || name.startsWith(p + "/")));
}

export async function readVaultSource(
    app: App,
    file: TFile,
    excluded: string,
    active: () => boolean,
) {
    const path = file.path;
    const cache = app.metadataCache as typeof app.metadataCache & {
        isUserIgnored?: (p: string) => boolean;
    };
    const adapter = app.vault.adapter as typeof app.vault.adapter & {
        getBasePath(): string;
        getFullPath(p: string): string;
    };
    if (
        !allowedPath(path, excluded) ||
        cache.isUserIgnored?.(path) !== false ||
        file.stat.size > 512 * 1024
    )
        throw Error("Source not available");
    const fs = nodeRequire<typeof import("fs/promises")>("fs/promises");
    const paths = nodeRequire<typeof import("path")>("path");
    const root = await fs.realpath(adapter.getBasePath());
    const real = await fs.realpath(adapter.getFullPath(path));
    if (
        !active() ||
        cache.isUserIgnored?.(path) !== false ||
        paths.relative(root, real).split(paths.sep).join("/") !== path ||
        file.path !== path
    )
        throw Error("Invalid source path");
    const data = await app.vault.read(file);
    if (file.path !== path || !active() || new TextEncoder().encode(data).byteLength > 512 * 1024)
        throw Error("Source changed");
    return data;
}
