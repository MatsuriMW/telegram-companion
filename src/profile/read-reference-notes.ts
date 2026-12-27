import { modelNoteBody } from "../journal/markdown-frontmatter";
import type { CompanionSettings } from "../settings/companion-settings";
import { markdownFiles } from "../platform/vault-markdown-files";
import type { App } from "obsidian";

export async function extraNotesText(app: App, cfg: CompanionSettings): Promise<string> {
    const out: string[] = [];
    const paths = String(cfg.extraNotes || "")
        .split("\n")
        .map((x) => x.trim().replace(/\/$/, ""))
        .filter(Boolean);
    for (const p of paths) {
        const f = markdownFiles(app.vault, p).pop();
        if (!f) continue;
        const t = modelNoteBody(await app.vault.cachedRead(f))
            .replace(/<!--[\s\S]*?-->/g, "")
            .trim()
            .slice(0, 2500);
        if (t) out.push(`【${f.basename}】（只取开头一段）\n${t}`);
    }
    return out.join("\n\n");
}
