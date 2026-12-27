import { profileMessage } from "./profile-review-message";
import { requireNoteBody } from "../journal/markdown-frontmatter";
import { tr } from "../localization/select-interface-language";
import type { CallbackResult } from "../telegram/routing/dispatch-companion-callback";
import type { ProfileOperations } from "./profile-workflow";
import type { ProfileNote } from "./profile-note";
import type { CompanionSettings } from "../settings/companion-settings";
import type { CompanionRuntimeState } from "../settings/companion-runtime-state";
import { ProfileFailure } from "./refresh-profile";
import type { App } from "obsidian";

export interface Suggestion {
    id: string;
    section: string;
    text: string;
}

export interface SuggestionSet {
    resultId?: string;
    profilePath?: string;
    kind: "week" | "manual" | "inc";
    lines: string[];
    items: Suggestion[];
    done: Record<string, string>;
}

export function parseProfileOut(
    out: string,
    sections: string[],
    maxRecent: number,
    maxSugs: number,
) {
    if (!/^\s*<<<近况>>>[\s\S]*?<<<建议>>>/.test(out)) throw new ProfileFailure("format");
    const lines = (s: string) =>
        s
            .split("\n")
            .map((l) => l.replace(/^\s*[-*]\s*/, "").trim())
            .filter((l) => l && !/^[（(]?(?:无|没有|留空)[）)]?$/.test(l));
    const recent = lines(
        (/<<<近况>>>\s*([\s\S]*?)(?:<<<建议>>>|$)/.exec(out) || [])[1] || "",
    ).slice(0, maxRecent);
    const sugs: { section: string; text: string }[] = [];
    for (const l of lines((/<<<建议>>>\s*([\s\S]*)$/.exec(out) || [])[1] || "")) {
        const m = /^(.+?)[｜|]\s*(.+)$/.exec(l);
        const section = m && sections.find((x) => x === m[1].trim());
        if (m && section && m[2].trim()) sugs.push({ section, text: m[2].trim() });
    }
    return { recent, sugs: sugs.slice(0, maxSugs) };
}
export async function reviewSuggestion(
    {
        app,
        cfg,
        state,
        note,
        ops,
    }: {
        app: App;
        cfg: CompanionSettings;
        state: CompanionRuntimeState;
        note: ProfileNote;
        ops: Pick<ProfileOperations, "save" | "disposed">;
    },
    act: string,
    id: string,
): Promise<CallbackResult> {
    const c = cfg;
    const ps = [state.sugs, state.incSugs].find(
        (p) => p && p.items && p.items.some((y) => y.id === id),
    );
    const x = ps?.items.find((y) => y.id === id);
    if (ops.disposed() || !ps || !x || (ps.profilePath && ps.profilePath !== c.profilePath))
        return { toast: tr("这条已经过期了", "This one has expired") };
    if (ps.done[id]) return { toast: tr("已经处理过了", "Already handled") };
    if (act === "pok") {
        const f = note.profileFile();
        if (!f) return { toast: tr("没找到陪伴档案", "No profile note found") };
        let ok = false;
        await app.vault.process(f, (txt) => {
            if (ops.disposed() || cfg.profilePath !== f.path) throw new ProfileFailure("conflict");
            const body = requireNoteBody(txt);
            const prefix = txt.slice(0, txt.length - body.length);
            const ls = body.split(/\r?\n/);
            const i = ls.findIndex((line) => note.sectionName(line) === x.section);
            if (i < 0) return txt;
            let j = i + 1;
            while (j < ls.length && !/^\S/.test(ls[j])) j++;
            while (j > i + 1 && !ls[j - 1].trim()) j--; // 插在这一节最后一个子项后面
            const entry = "\t- " + x.text;
            if (!ls.slice(i + 1, j).includes(entry)) ls.splice(j, 0, entry);
            ok = true;
            return prefix + ls.join(txt.includes("\r\n") ? "\r\n" : "\n");
        });
        if (!ok)
            return {
                toast: tr(
                    `档案里没找到「${x.section}」这一节`,
                    `No “${x.section}” section in the profile`,
                ),
            };
    }
    ps.done[id] = act === "pok" ? "✅" : "❌";
    await ops.save();
    if (!ps.lines) ps.lines = note.recentLines(await note.profileText());
    const m = profileMessage(ps);
    return {
        toast:
            act === "pok"
                ? tr(`已记进「${x.section}」`, `Added to “${x.section}”`)
                : tr("好，不记", "OK, skipped"),
        edit: m.text,
        markup: m.markup || { inline_keyboard: [] },
    };
}
