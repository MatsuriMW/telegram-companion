import { todayStatus } from "../journal/today-task-status";
import { tr } from "../localization/select-interface-language";
import { esc } from "../telegram/delivery/format-telegram-html";
import type { JournalContext } from "../journal/collect-journal-context";
import { quipWords } from "./detect-mood";
import type { Quip, CompanionSettings } from "../settings/companion-settings";
import type { App } from "obsidian";

const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
export function matchQuip(
    cfg: CompanionSettings,
    said: string,
): { q: Quip; word: string; n: number } | null {
    const s = String(said || "")
        .trim()
        .replace(/[!！~～。.?？\s]+$/, "")
        .toLowerCase();
    if (!s || s.length > 40) return null;
    for (const q of cfg.quips || []) {
        const words = quipWords(q);
        if (!words.length) continue;
        if (q.kind === "echo") {
            // 整句只由口癖（可以重复、夹标点）组成
            const one = `(?:${words.map(escRe).join("|")})`;
            if (!new RegExp(`^(?:${one}[!！~～。.\\s]*)+$`).test(s)) continue;
            const hits = s.match(new RegExp(one, "g")) || [];
            return { q, word: hits[0] ?? words[0], n: Math.max(hits.length, 1) };
        }
        const hit = words.find((w) => w === s);
        if (hit) return { q, word: hit, n: 1 };
    }
    return null;
}
/** 这句是不是口癖：是的话返回马上要回的话，以及回完要不要进入对话模式。 */
export async function quickReply(
    {
        app,
        cfg,
        journal,
        m,
    }: { app: App; cfg: CompanionSettings; journal: JournalContext; m: string },
    said: string,
): Promise<{ html: string; chat: boolean } | null> {
    if (!cfg.quipsOn) return null;
    const hit = matchQuip(cfg, said);
    if (!hit) return null;
    const { q, word, n } = hit;
    const short = (x: string) => esc(x.length > 24 ? x.slice(0, 24) + "…" : x);
    const h = new Date().getHours();
    const lines: string[] = [];
    if (q.kind === "reply") {
        const replies = String(q.replies || "")
            .split("\n")
            .map((x) => x.trim())
            .filter(Boolean);
        lines.push(esc(replies.length ? pick(replies) : tr("收到 🫶", "Got it 🫶")));
    } else {
        const st = await todayStatus(app, journal);
        if (q.kind === "echo") {
            lines.push(`${esc(word.repeat(Math.min(n + 1, 7)))}${tr("！", "! ")}${m}`);
            lines.push(
                pick([
                    tr(
                        `听到「${esc(word)}」就知道你心情不错 😆`,
                        `“${esc(word)}” means you're in a good mood 😆`,
                    ),
                    tr("收到一只开心的你 ✨", "One happy you, received ✨"),
                    tr("今天是有什么好事吗？👀", "Did something good happen today? 👀"),
                    tr("听起来很有精神 💚", "You sound full of energy 💚"),
                    tr(
                        "开心就多说两声，我都接着 🫶",
                        "Say it as many times as you like, I'm here 🫶",
                    ),
                ]),
            );
            if (st.doing.length)
                lines.push(
                    tr(
                        `⭐ 一边做「${short(st.doing[0])}」一边开心，状态很可以`,
                        `⭐ Happy while working on “${short(st.doing[0])}”, nice`,
                    ),
                );
            else if (st.lastDone)
                lines.push(
                    tr(
                        `🎉 是因为刚搞定「${short(st.lastDone)}」吗`,
                        `🎉 Is it because you just finished “${short(st.lastDone)}”?`,
                    ),
                );
            else if (st.done >= 5)
                lines.push(
                    tr(
                        `💪 今天已经做完 ${st.done} 件了，开心得理直气壮`,
                        `💪 ${st.done} things done today, you've earned it`,
                    ),
                );
        } else {
            lines.push(
                h < 5
                    ? pick([
                          tr("这么晚还在呀 🌙", "Still up this late 🌙"),
                          tr("还没睡呀，夜猫子 🦉", "Not asleep yet, night owl 🦉"),
                      ])
                    : h < 11
                      ? pick([tr("早呀 ☀️", "Morning ☀️"), tr("早上好 🌤", "Good morning 🌤")])
                      : h < 14
                        ? tr("中午好 🍚", "Hi, lunchtime 🍚")
                        : h < 18
                          ? pick([
                                tr("下午好 ☕️", "Good afternoon ☕️"),
                                tr("来啦 🙌", "Hey there 🙌"),
                            ])
                          : pick([
                                tr("晚上好 🌙", "Good evening 🌙"),
                                tr("今天辛苦啦 🫶", "Long day, well done 🫶"),
                            ]),
            );
            if (st.doing.length)
                lines.push(
                    tr(
                        `⭐ 你在做「${short(st.doing[0])}」`,
                        `⭐ You're working on “${short(st.doing[0])}”`,
                    ),
                );
            if (st.done)
                lines.push(tr(`✅ 今天已经做完 ${st.done} 件了`, `✅ ${st.done} done today`)); // 打招呼不提还剩多少，免得有压力
            if (h < 5)
                lines.push(
                    pick([
                        tr("别熬太狠，困了就说一声「睡了」😴", "Don't stay up too late 😴"),
                        tr(
                            "今天的事可以明天再接着来 🌙",
                            "Today's things can wait until tomorrow 🌙",
                        ),
                    ]),
                );
            lines.push(
                pick([
                    tr("想聊什么都可以 💬", "Happy to talk about anything 💬"),
                    tr("我在，随时说 💬", "I'm here whenever 💬"),
                    tr(
                        `有事说事，没事打个招呼也行 ${m}`,
                        `Say what's on your mind, or just say hi ${m}`,
                    ),
                ]),
            );
        }
    }
    return { html: lines.join("\n"), chat: !!q.chat };
}
