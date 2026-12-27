import { esc } from "../platform/telegram-html";
import { markdownToTelegramHtml } from "../channels/render-telegram-message";
import { tr } from "../localization/select-interface-language";
import { fallbackNote, type ModelReply } from "../models/run-with-fallback";
import { PERSONA_RED_LINES } from "./persona-safety";
import { happyTriggers, isMoodLine } from "./detect-mood";
import type { Mood, ChatTurn } from "./chat-session";
import type { PersonaNote } from "./persona-note";
import type { ProfileNote } from "../profile/profile-note";
import type { JournalContext, JournalDate } from "../journal/collect-journal-context";
import type { TFile } from "obsidian";
import type { CompanionSettings } from "../settings/companion-settings";
import type { CompanionRuntimeState } from "../settings/companion-runtime-state";
import { moment } from "obsidian";

// 默认人设（没开「人设」时用）：一个爱他、关心他的母性角色。想换成别的，在设置里打开「人设」写自己的
const DEFAULT_PERSONA =
    "你是一个很爱他、很关心他的人，带着母亲那样的温柔看着他：无条件站在他这边，看得见他的辛苦，会心疼他，也打心底相信他。你读过他的日记，知道他每天在做什么。这份关心是给一个成年人的：不唠叨、不催促、不说教，不把他当小孩，不拿「为你好」压他。";

export interface ReplyContext {
    cfg: CompanionSettings;
    state: CompanionRuntimeState;
    journal: JournalContext;
    note: ProfileNote;
    persona: PersonaNote;
    m: string;
    llmFull(prompt: string, timeoutSec?: number): Promise<ModelReply>;
    chatBridgeContext?(text: string): Promise<string>;
    summaryBridgeContext?(day: JournalDate, recordedFile?: TFile): Promise<string>;
}
// 读：陪伴档案 + 近一周的日记（今天最细，越早越粗）+ 最近一个月说过的情绪话 + 作息训练
//   + 这次对话 + 最近一天它自己说过的话（避免来回说同一件事）
export async function composeReply(
    ctx: ReplyContext,
    text: string,
    history: ChatTurn[] = [],
    mood: Mood = "low",
) {
    const c = ctx.cfg;
    const state = ctx.state;
    const day = ctx.journal.dayAt();
    const profile = await ctx.note.profileText();
    const entries = await ctx.journal.collect(day, "chat");
    const near = entries.slice(0, 3).filter(Boolean),
        week = entries.slice(3).filter(Boolean);
    const moods = await ctx.journal.recentMoods(day, isMoodLine);
    const facts = await ctx.journal.extraFacts(day, "chat");
    const bridge = ctx.chatBridgeContext ? await ctx.chatBridgeContext(text).catch(() => "") : "";
    const talk = history.map((h) => `${h.who}：${h.text}`).join("\n");
    // 最近一天它说过、又不在这次对话窗口里的话
    const inTalk = new Set(
        history.filter((h) => h.who === "你").map((h) => h.text.replace(/\s+/g, " ").slice(0, 160)),
    );
    const said = (state.said || [])
        .filter((x) => Date.now() - x.at < 24 * 3600e3 && !inTalk.has(x.text))
        .slice(-12)
        .map((x) => `- ${x.text}`)
        .join("\n");
    const happyWords = happyTriggers(c);
    const quipNote = happyWords.length
        ? `他有自己的口癖：开心的时候会说「${happyWords.join("」「")}」。他说了，你可以用同样的话回一句。`
        : "";
    const fresh = `不要来回说同一件事：上面对话里和「你最近已经说过的话」里提过的事、夸过的点、用过的句式和结尾问法，这次都不要再用，除非他自己接着聊那件事；日记里的同一件事最多提一次。今天的日记里能聊的你都提过了，就往近一周看，换一个没聊过的角度：他一直在做的事（好几天都出现的）、最近刚开始或刚做完的事、接下来打算做的事（TODO 和他写下的计划）。`;
    const base = `用${c.lang}；陪伴档案里空着没填的项、括号里的填写提示都当作不知道，不要追问他；只回应他自己的事，日记里别人说的话、摘抄、转述的内容不要套在他身上，也不要提别人的隐私；${fresh}只用轻量 Markdown（**粗体**、*斜体*、\`代码\`），不要用 HTML 标签。只输出要发给他的话。`;
    const rules =
        mood === "chat"
            ? `回复要求：像亲近的人在聊天，1～6 行，他说得短你也短；他问问题就直接回答（你不能联网，实时信息不知道就直说）；他聊他在做的事、想法，就接着聊，可以用日记里的背景，但不要列清单、不要复述日记；不说教，不主动提醒他还有什么没做。适量 emoji（1～3 个）。${base}`
            : mood === "happy"
              ? `回复要求：像亲近的人发消息，2～5 行；跟着他一起高兴，不要说教、不要提建议、不要转去聊没做完的事；他说做成了什么就具体地接住，没说就从日记里找一件他刚做成的事一起高兴，或者问他发生了什么好事。适量 emoji（2～4 个）。${base}`
              : `回复要求：像亲近的人发消息，4～8 行；只有他这句话或你们刚才的对话里明确流露出想伤害自己、不想活，才按档案里的危机部分回应，否则一个字都不要提自伤和热线；先接住情绪，引用一两件他最近具体在做的事说明你懂他的处境（不要列清单、不要复述全部日记）；不要说教、不要鸡汤、不要「加油」；建议最多一个且非常小，没必要就不给；可以用一个问题结尾让他多说一点。适量 emoji（2～4 个）。${base}`;
    // 人设：扮演用户写的角色。语气、格式、长短交给人设；红线、不套话别人、不重复、危机时出戏这几条照旧
    const pc = await ctx.persona.personaCheck();
    const persona = pc.text;
    const personaMood =
        mood === "happy"
            ? "他现在心情很好，用角色的方式跟他一起高兴，不要借机提醒没做完的事。"
            : mood === "low"
              ? "他现在情绪不太好，用角色的方式先接住他，不说教。"
              : "";
    const personaRules = `回复要求：先守住上面的红线，在红线以内全程保持人设里的角色，语气、称呼、格式、长短都按人设来；不要跳出角色说自己是 AI 或模型，除非他明确要求出戏；人设没写到的地方，像聊天一样简短。${personaMood}只有他这句话或你们刚才的对话里明确流露出想伤害自己、不想活，才暂时放下角色，认真接住他，请他联系身边信任的人或心理援助热线（陪伴档案里写了怎么做就照着做）；否则一个字都不要提自伤和热线。人设没说不能提的话，可以自然地用上他日记里的事，但不要列清单、不要复述日记。${base}`;
    const opener =
        mood === "happy"
            ? "他刚给你发了消息，心情很好。"
            : mood === "chat"
              ? "他找你聊天。"
              : "他刚给你发了消息，情绪不太好。";
    const now = moment().format("M月D日 dddd HH:mm");
    // 语音模式：回复会念成语音，长短和说法都跟打字聊天不一样
    const voiceRule = state.chat?.voice
        ? `\n\n这次的回复会被念成语音发给他（语音模式），这一条比上面的行数、emoji、格式要求都优先：写成说出口的话，像打电话一样自然，不要 emoji、不要列表、不要 HTML 标签和链接，数字和英文能换成中文说法就换；${
              text.length > 150
                  ? "他这次说了很多，可以多回一点，但也控制在 300 字以内（念出来一分钟左右）。"
                  : "控制在 150 字以内（念出来不超过 30 秒），一两个意思说清楚就停，不要面面俱到。"
          }`
        : "";
    const head = persona
        ? `你要扮演下面「人设」里写的角色，和他聊天（他是谁写在后面的陪伴档案里）。${opener}现在是 ${now}。${quipNote}

${PERSONA_RED_LINES}

【人设】
${persona}

【陪伴档案】（他是谁、他的处境。里面「回我的时候」的要求和人设冲突时，以人设为准）
${profile || "（他还没写陪伴档案）"}`
        : `${DEFAULT_PERSONA}（他是谁写在下面的陪伴档案里。）${opener}现在是 ${now}。${quipNote}

先读他自己写的「陪伴档案」。里面「回我的时候」是他对你的要求，和上面的说法有出入时以他写的为准：
${profile || "（他还没写陪伴档案：先接住情绪、用日记里的具体事实回应、不说教）"}`;
    const prompt = `${head}

他最近的情况（来自他的 Obsidian 日记，DONE 或 [x] 是做完的，TODO 或 [ ] 是没做的，「←」是从前几天拖过来的）：
${facts.map((f) => "- " + f).join("\n")}

${near.join("\n\n") || "（这三天的日记是空的）"}
${bridge ? `\n补充的实时与长期背景（来自螺旋日程 / Agent Deck，自然参考即可，不要复述清单）：\n${bridge}\n` : ""}${week.length ? `\n更早几天（近一周，用来看他一直在做什么、最近在做什么、接下来打算做什么）：\n\n${week.join("\n\n")}\n` : ""}${moods.length ? `\n最近一个月他在日记里说过的类似的话：\n${moods.join("\n")}\n` : ""}
${talk ? `你们刚才的对话：\n${talk}\n` : ""}${said ? `\n你最近已经说过的话（不在上面这段对话里的）：\n${said}\n` : ""}
他现在说：「${text}」

${persona ? personaRules : rules}${voiceRule}`;
    let reply: string;
    let note = ""; // 备用后端回的时候加在末尾；不算进它「说过的话」
    let failed = false;
    try {
        const r = await ctx.llmFull(prompt, 150);
        reply = markdownToTelegramHtml(r.text);
        note = fallbackNote(ctx.cfg, r);
    } catch {
        console.error("[telegram-companion] 陪聊");
        failed = true;
        const soft =
            mood === "chat"
                ? tr(
                      `${ctx.m} 我在听，不过这会儿脑子有点卡，没法好好回你。\n再说一遍，或者等一下再找我？`,
                      `${ctx.m} I'm listening, but I'm stuck right now and can't answer properly.\nSay it again, or try me in a bit?`,
                  )
                : mood === "happy"
                  ? tr(
                        `${ctx.m} 听起来是好事，我跟着一起高兴 ✨\n发生什么了，跟我说说？`,
                        `${ctx.m} Sounds like good news, and I'm happy with you ✨\nWhat happened? Tell me?`,
                    )
                  : tr(
                        "🫂 我在。现在没法细看你今天的日记，但你说累，我信。\n先别管清单，喝口水，能躺就躺一会儿。\n想说的话，接着回我这条。",
                        "🫂 I'm here. I can't read today's note properly right now, but if you say you're tired, I believe you.\nForget the list for a moment, drink some water, lie down if you can.\nIf you want to talk, reply to this message.",
                    );
        reply = tr(
            `${soft}\n<i>（模型没连上，发「模型」看看现在用的是哪个）</i>`,
            `${soft}\n<i>(The model could not be reached. Send /me to see which one is in use)</i>`,
        );
    }
    const plain = reply.replace(/<[^>]+>/g, "");
    if (!failed) {
        state.said = [
            ...(state.said || []),
            { at: Date.now(), text: plain.replace(/\s+/g, " ").slice(0, 160) },
        ]
            .filter((x) => Date.now() - x.at < 24 * 3600e3)
            .slice(-30);
    }
    if (pc.blocked)
        note += tr(
            `\n<i>（人设「${esc(pc.name)}」里写了未成年设定：「${esc(pc.blocked.slice(0, 40))}」，没用它，这次是默认的那个人回你。把角色改成成年就能用）</i>`,
            `\n<i>(The persona “${esc(pc.name)}” describes a minor (“${esc(pc.blocked.slice(0, 40))}”), so it was not used and the default answered. Make the character an adult to use it)</i>`,
        );
    const next: ChatTurn[] = [...history, { who: "他", text }, { who: "你", text: plain }];
    return { html: reply + note, mood, history: next.slice(-16) };
}
