export function chatCommand(said: string): "enter" | "voice" | "exit" | null {
    const s = String(said || "")
        .trim()
        .replace(/[!！。.~～\s]+$/, "");
    if (s === "/chat") return "enter";
    if (/^(?:\/voice|语音模式|语音对话|语音聊天|用语音回我|说给我听)$/i.test(s)) return "voice";
    if (
        /^(?:退出(?:对话|聊天)?(?:模式)?|记录模式|回到记录模式|不聊了|先不聊了|结束对话|\/record|\/exit)$/.test(
            s,
        )
    ) {
        return "exit";
    }
    return null;
}
/**
 * 进入对话模式的说法（设置里自己定）：整句就是它返回 "whole"，以它开头、后面还有话返回 "lead"。
 * 英文字母、数字结尾的说法后面要隔开，免得「let's talk」误中「let's talking」。
 */
export function chatTrigger(chatWords: string, said: string): "whole" | "lead" | null {
    const s = String(said || "").trim();
    const low = s.toLowerCase();
    let best = "";
    for (const w of String(chatWords || "").split(/[,，、\n]+/)) {
        const t = w.trim().toLowerCase();
        if (!t || t.length <= best.length || !low.startsWith(t)) continue;
        if (/[a-z0-9]$/.test(t) && /^[a-z0-9]/.test(low.slice(t.length))) continue;
        best = t;
    }
    if (!best) return null;
    return low.slice(best.length).replace(/[\s,，:：、!！。.~～?？…]+/g, "") ? "lead" : "whole";
}
