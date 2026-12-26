import { modelNoteBody } from "../journal/markdown-frontmatter";
import type { CompanionSettings } from "../settings/companion-settings";
import { type App, TFolder, TFile } from "obsidian";

export async function extraNotesText(app: App, cfg: CompanionSettings): Promise<string> {
    const out: string[] = [];
    const paths = String(cfg.extraNotes || "")
        .split("\n")
        .map((x) => x.trim().replace(/\/$/, ""))
        .filter(Boolean);
    for (const p of paths) {
        let f = app.vault.getAbstractFileByPath(p);
        if (f instanceof TFolder) {
            // 文件夹：取文件名排最后的那一篇
            const notes = f.children.filter(
                (x): x is TFile => x instanceof TFile && x.extension === "md",
            );
            f = notes.sort((a, b) => b.name.localeCompare(a.name))[0] ?? null;
        }
        if (!(f instanceof TFile)) continue;
        const t = modelNoteBody(await app.vault.cachedRead(f))
            .replace(/<!--[\s\S]*?-->/g, "")
            .trim()
            .slice(0, 2500);
        if (t) out.push(`【${f.basename}】（只取开头一段）\n${t}`);
    }
    return out.join("\n\n");
}
