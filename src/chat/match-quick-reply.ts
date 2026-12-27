import { triggerWords } from "../commands/trigger-words";
import type { CompanionSettings, Quip } from "../settings/companion-settings";

const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export function matchQuip(
    cfg: Pick<CompanionSettings, "quips">,
    said: string,
): { q: Quip; word: string; n: number } | null {
    const s = String(said || "")
        .trim()
        .replace(/[!！~～。.?？\s]+$/, "")
        .toLowerCase();
    if (!s || s.length > 40) return null;
    for (const q of cfg.quips || []) {
        const words = triggerWords(q.words);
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
