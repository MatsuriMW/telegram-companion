import type { CustomCommand } from "./custom-command";

// 自定义命令：触发词自己定（「?」「!」「zz」「灵感」「/idea」都行），能做三类事：
//   alias  当成发了某条内置指令（「日程」→ /now、「zz」→ 睡了）
//   note   把触发词后面的话按格式记到一篇笔记里（路径空着就记到平时记消息的地方）
//   ask    带着陪伴档案和近一周的日记，按写好的提示词问模型

const TRAIL = /[!！。.~～?？\s]+$/;
export const triggers = (c: CustomCommand): string[] =>
    String(c.words || "")
        .split(/[,，、\n]+/)
        .map((w) => w.trim().toLowerCase())
        .filter(Boolean);

/**
 * Whether a message is one of the custom commands. Returns the command, the trigger
 * that matched and the words after it. When several triggers fit, the longest wins
 * ("??" over "?").
 */
export function matchCustom(
    cmds: CustomCommand[] | undefined,
    said: string,
): { cmd: CustomCommand; word: string; rest: string } | null {
    const s = String(said || "").trim();
    const low = s.toLowerCase();
    let best: { cmd: CustomCommand; word: string; rest: string } | null = null;
    for (const cmd of cmds || []) {
        for (const w of triggers(cmd)) {
            if (best && w.length <= best.word.length) continue;
            if (cmd.kind === "alias") {
                // 整句就是触发词；句尾的标点和语气不算（触发词本身是「?」也行）
                if (low === w || low.replace(TRAIL, "") === w) best = { cmd, word: w, rest: "" };
                continue;
            }
            if (!low.startsWith(w)) continue;
            const after = s.slice(w.length);
            // 字母、汉字结尾的触发词，后面要隔开（「灵感 …」「灵感：…」）；符号结尾的可以直接接（「!买牛奶」）
            if (after.replace(TRAIL, "") && /[\p{L}\p{N}]$/u.test(w) && !/^[\s:：]/.test(after))
                continue;
            const rest = after.replace(/^[\s:：]+/, "").trim();
            best = { cmd, word: w, rest: rest.replace(TRAIL, "") ? rest : "" };
        }
    }
    return best;
}
