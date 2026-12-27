import { journalLines, digestJournal } from "./journal-digest";
import { notifyPlugin } from "../integrations/nautilus-notify";
import { resolveDailyNote } from "./resolve-daily-note";
import { journalDay } from "./journal-day";
import { type App, type TFile, moment } from "obsidian";

export type JournalDate = ReturnType<typeof moment>;
export class JournalContext {
    constructor(
        private app: App,
        private cutoff: () => string,
    ) {}
    dayAt(at = moment()): JournalDate {
        return journalDay(this.app, this.cutoff(), at);
    }
    async readDay(day: JournalDate): Promise<string> {
        const file = resolveDailyNote(this.app, day).find();
        return file ? this.app.vault.cachedRead(file) : "";
    }
    // 「任务提醒」装着的话，补上作息、训练、螺旋日程的统计
    async extraFacts(day: JournalDate, scope: "chat" | "day" | "week"): Promise<string[]> {
        const nn = notifyPlugin(this.app);
        try {
            return nn && nn.companionFacts ? await nn.companionFacts(day, scope) : [];
        } catch {
            return [];
        }
    }

    async collect(
        day: JournalDate,
        purpose: "day" | "ask" | "chat" | "week",
        recordedFile?: TFile,
    ) {
        if (purpose === "day") {
            const text = recordedFile
                ? await this.app.vault.read(recordedFile)
                : await this.readDay(day);
            return [digestJournal(text, 220)];
        }
        const days: string[] = [];
        for (let offset = 0; offset < 7; offset++) {
            const i = purpose === "week" ? 6 - offset : offset;
            const d = day.clone().subtract(i, "day");
            const limit =
                purpose === "week" ? 80 : i === 0 ? 120 : purpose === "ask" ? 40 : i < 3 ? 50 : 30;
            const text = digestJournal(await this.readDay(d), limit);
            const today = purpose !== "week" && i === 0 ? "（今天）" : "";
            days.push(text ? `### ${d.format("MM-DD dddd")}${today}\n${text}` : "");
        }
        return days;
    }
    async recentMoods(day: JournalDate, matches: (line: string) => boolean) {
        const moods: string[] = [];
        for (let i = 1; i <= 30 && moods.length < 12; i++) {
            const d = day.clone().subtract(i, "day");
            for (const l of journalLines(await this.readDay(d))) {
                const s = l.replace(/^\s*-\s*/, "").trim();
                if (s.length <= 60 && matches(s)) moods.push(`${d.format("MM-DD")}：${s}`);
                if (moods.length === 12) break;
            }
        }
        return moods;
    }
}
