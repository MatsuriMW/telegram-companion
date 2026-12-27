import { journalLines } from "./journal-digest";
import { spiralPlugin } from "../integrations/nautilus-spiral";
import type { JournalContext } from "./collect-journal-context";
import type { App } from "obsidian";

export async function todayStatus(
    app: App,
    journal: JournalContext,
): Promise<{ doing: string[]; done: number; lastDone: string | null }> {
    const np = spiralPlugin(app);
    const out = { doing: [] as string[], done: 0, lastDone: null as string | null };
    const txt = await journal.readDay(journal.dayAt());
    try {
        if (np) {
            const tasks = np.core
                .parseJournal(txt, np.settings)
                .filter((i) => i.kind === "task" && !i.container);
            out.doing = tasks.filter((t) => t.state === "open" && t.doing).map((t) => t.label);
            out.done = tasks.filter((t) => t.state === "done").length;
            const last = tasks
                .filter((t) => t.state === "done" && t.stamp != null)
                .sort((a, b) => (b.stamp ?? 0) - (a.stamp ?? 0))[0];
            out.lastDone = last ? last.label : null;
            return out;
        }
    } catch {
        /* 解析不了就按下面的简单规则 */
    }
    const label = (l: string) =>
        l
            .replace(/^\s*-\s+(?:\[.\]|[A-Z]+)\s+/, "")
            .replace(/^\d{1,2}:\d{2}(?:-\d{1,2}:\d{2})?\s+/, "")
            .trim();
    const ls = [...journalLines(txt)];
    out.doing = ls.filter((l) => /^\s*-\s+(?:DOING|NOW|\[\/\])\s/.test(l)).map(label);
    const done = ls.filter((l) => /^\s*-\s+(?:DONE|\[[xX]\])\s/.test(l)).map(label);
    out.done = done.length;
    out.lastDone = done[done.length - 1] || null;
    return out;
}
