import type { Mood } from "./chat-session";
import type { CompanionSettings, Quip } from "../settings/companion-settings";

// 情绪话：自动进入对话模式的触发词，也用来从日记里捞「最近说过的类似的话」；FEEL_SKIP 先去掉容易误判的词
const FEEL_RE =
    /(好?累|难受|好?烦|崩溃|焦虑|难过|伤心|想哭|哭了|emo|撑不住|不想活|想死|没意思|好丧|郁闷|压力好?大|心累|孤独|迷茫|自我怀疑|痛苦|绝望|委屈|失眠|睡不着|不开心|抑郁|好废|想她|想他|想你了|好想你)/i;
const HAPPY_RE =
    /(好?开心|太好了|太棒了|好棒|好耶|耶+[!！~～]*$|搞定了?|成了|做完了|哈哈哈+|嘿嘿|nice|好爽|赢了|过了|激动|兴奋)/i;
// The same in English, on word boundaries ("tired" yes, "retired" no).
const FEEL_RE_EN =
    /\b(so tired|exhausted|burn(?:ed|t) out|stressed|anxious|overwhelmed|depressed|sad|lonely|miserable|can'?t sleep|hopeless|want to die|feel(?:ing)? (?:awful|terrible|down|low))\b/i;
const HAPPY_RE_EN =
    /\b(so happy|yay+|woo+hoo+|nailed it|awesome|i did it|finally done|great news|excited)\b/i;
const FEEL_SKIP = /累计|积累|累积|麻烦|烦请|没意思的话|成了一个|过了一遍/g;

export const quipWords = (q: Quip) =>
    String(q.words || "")
        .split(/[,，、\n]+/)
        .map((w) => w.trim().toLowerCase())
        .filter(Boolean);

export function happyTriggers(cfg: CompanionSettings): string[] {
    return (cfg.quips || []).filter((q) => q.happy).flatMap(quipWords);
}
/** 情绪短句：难受 → low，开心（含标了「开心」的口癖）→ happy；任务行、链接、长摘录不算。 */
export function moodOf(cfg: CompanionSettings, text: string): Mood | null {
    const s = String(text || "").trim();
    if (
        !cfg.enabled ||
        s.length > 40 ||
        /^(?:TODO|DONE|DOING|LATER|NOW|FAILED|WAITING|CANCELED)\b/.test(s) ||
        /https?:\/\//.test(s)
    ) {
        return null;
    }
    const t = s.replace(FEEL_SKIP, "");
    if (FEEL_RE.test(t) || FEEL_RE_EN.test(t)) return "low";
    const low = t.toLowerCase();
    if (HAPPY_RE.test(t) || HAPPY_RE_EN.test(t) || happyTriggers(cfg).some((w) => low.includes(w)))
        return "happy";
    return null;
}

export function isMoodLine(s: string) {
    return FEEL_RE.test(s.replace(FEEL_SKIP, "")) || FEEL_RE_EN.test(s);
}
