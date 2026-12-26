import type TGInbox from "../plugin/telegram-companion-plugin";
import { mergeChatFacts } from "../profile/merge-chat-facts";
import {
    type RefreshWork,
    type ProfileResult,
    resendable,
    refreshProfile,
    deliverProfile,
    ProfileWrites,
    ProfileFailure,
} from "../profile/refresh-profile";
import { shouldRefresh, restoreRefresh, refreshStatus } from "../profile/weekly-refresh";
import { journalLines, digestJournal } from "../journal/journal-digest";
import { requireNoteBody, modelNoteBody } from "../journal/markdown-frontmatter";
import { journalDay } from "../journal/journal-day";
import { resolveDailyNote } from "../journal/resolve-daily-note";
import { spiralPlugin } from "../integrations/nautilus-spiral";
import { notifyPlugin } from "../integrations/nautilus-notify";
import {
    setBackend,
    fallbackBackend,
    callModel,
    backendShort,
    backendLabel,
    backendChoices,
} from "./llm";
import { type ModelReply, FallbackRunner } from "./fallback";
import { PERSONA_RED_LINES, minorPersonaLine } from "./red-lines";
import {
    type SuggestionSet,
    type Quip,
    type Mood,
    type CompanionSettings,
    type ChatTurn,
    type ChatMemoryItem,
    type ChatState,
    type Backend,
    COMPANION_DEFAULTS,
} from "./types";
import { tr } from "../localization/select-interface-language";
import { type VoiceMode, synthesize, speakable } from "./voice";
import { debounce, moment, normalizePath, TFile, TFolder, type App } from "obsidian";

// 陪伴：对话模式 / 记录模式、读日记回话、口癖的即时回应、收工小结、
// 陪伴档案（画像）的每周更新和对话结束后的增量整理。
// 只依赖本插件和日记；装了「螺旋日程」「任务提醒」时多读一些数据（日界、作息、训练），没装也能用。

type Moment = ReturnType<typeof moment>;
type InlineKeyboard = { inline_keyboard: { text: string; callback_data: string }[][] };
export interface CallbackResult {
    toast: string;
    edit?: string;
    markup?: InlineKeyboard;
}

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

const PROFILE_TEMPLATE_ZH = `> 陪伴机器人每次回你之前都会先读这一页，为的是在聊天时更了解你一点。想改它说话的方式，直接改这页，下一条消息就生效。
> 每一项都是选填的：不想说的就空着或者整行删掉，它会当作不知道，不会追问。
> 这页只存在你自己的库里，不会上传到任何地方保存。唯一会读到它的是你在设置里选的那个模型：生成回复时，这页会和日记摘要一起发过去；模型选本机的 Ollama 的话，就完全不出你的电脑。

- 基本信息
	- 怎么称呼我：
	- 性别：
	- 年龄：
	- 教育程度：
	- MBTI：
	- 职业：
	- 最近在关心什么：
- 我是谁
	- （做什么、最近在忙什么、作息）
	- （在乎的人，和他们的情况）
- 我累的时候通常是因为什么
	- （最好引用自己日记里的原话）
- 回我的时候
	- 先接住情绪，再谈别的；不要一上来给方案
	- 不要哄、不要鸡汤；肯定我的时候用日记里的具体事实
	- 建议最多一个，而且要小；我没问可以不给
	- 短一点，像发消息，不像写报告
- 我开心的时候
	- 跟着高兴就好，别借机提醒没做完的事
- 如果我说了想伤害自己的话
	- 只有这一次真的说了才用这条
	- 先陪着，再请我联系身边信任的人或当地的心理援助热线
`;

const PERSONA_TEMPLATE_ZH = `> 打开设置里的「人设」以后，机器人回你时会扮演这页写的角色。想换角色就改这页；想要多个角色，把设置里的路径填成一个文件夹，每篇笔记写一个，在 Telegram 里发「人设」切换。
> 不管这页怎么写，有几条红线不变：角色一律是成年人，不写露骨内容，钱、医疗、法律的事不替你拍板，不演操控你的人格。这页里明写未满 18 岁或未成年的话，插件不会用这份人设。

- 你是谁
	- （角色的名字、身份、性格，和我是什么关系）
- 怎么说话
	- （语气、口头禅、怎么称呼我）
	- （格式：比如动作和神态写在括号里；一次回几行）
- 我的日记
	- （比如：你知道我每天在做什么，可以自然地提起。或者：不要提日记里的事，只按角色聊）
- 不要做的事
	- （比如：不要跳出角色解释自己是 AI）
`;

const PROFILE_TEMPLATE_EN = `> The companion bot reads this page before every reply, so it knows you a little better when you chat. To change how it talks to you, edit this page; it applies from the next message.
> Every item is optional: leave out anything you don't want to say, or delete the line. It treats a blank as unknown and won't ask about it.
> This page stays in your own vault. The only thing that reads it is the model you chose in the settings: it is sent along with a summary of your daily notes when a reply is written. With a local Ollama model it never leaves your computer.

- Basics
	- What to call me:
	- Gender:
	- Age:
	- Education:
	- MBTI:
	- Job:
	- What I care about lately:
- Who I am
	- (what I do, what keeps me busy lately, my daily rhythm)
	- (people I care about, and how they are)
- What usually wears me out
	- (quoting my own daily notes works best)
- When you answer me
	- Meet the feeling first, then anything else; don't jump to solutions
	- No sugar-coating or empty encouragement; when you praise me, use concrete things from my notes
	- At most one suggestion, and a small one; none if I didn't ask
	- Keep it short, like a message, not a report
- When I'm happy
	- Just be happy with me; don't use it to remind me of unfinished things
- If I say I want to hurt myself
	- Only use this when I actually said so this time
	- Stay with me first, then ask me to reach out to someone I trust or a local crisis line
`;

const PERSONA_TEMPLATE_EN = `> With “Persona” turned on in the settings, the bot answers as the character described here. Edit this page to change the character. For several characters, point the setting at a folder with one note per character, and switch with /persona in Telegram.
> Whatever this page says, a few red lines hold: every character is an adult, nothing sexually explicit, no money, medical or legal decisions made for you, and no character that manipulates you. A note that states an age under 18 or says the character is a minor is not used.

- Who you are
	- (the character's name, role, personality, and how they relate to me)
- How you talk
	- (tone, catchphrases, what you call me)
	- (format: e.g. actions in parentheses; how many lines per reply)
- My daily notes
	- (e.g. you know what I do every day and can bring it up naturally. Or: don't mention my notes, just stay in character)
- Things not to do
	- (e.g. don't step out of character to explain you are an AI)
`;

const PROFILE_TEMPLATE = (): string => tr(PROFILE_TEMPLATE_ZH, PROFILE_TEMPLATE_EN);
const PERSONA_TEMPLATE = (): string => tr(PERSONA_TEMPLATE_ZH, PERSONA_TEMPLATE_EN);

/** The auto-maintained last section of the profile; the Chinese and English headings both count. */
const RECENT_HEAD = /^- 🔄 (近况|Recently)/;

// 默认人设（没开「人设」时用）：一个爱他、关心他的母性角色。想换成别的，在设置里打开「人设」写自己的
const DEFAULT_PERSONA =
    "你是一个很爱他、很关心他的人，带着母亲那样的温柔看着他：无条件站在他这边，看得见他的辛苦，会心疼他，也打心底相信他。你读过他的日记，知道他每天在做什么。这份关心是给一个成年人的：不唠叨、不催促、不说教，不把他当小孩，不拿「为你好」压他。";

const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
const quipWords = (q: Quip) =>
    String(q.words || "")
        .split(/[,，、\n]+/)
        .map((w) => w.trim().toLowerCase())
        .filter(Boolean);

export class Companion {
    app: App;
    cfg: CompanionSettings;
    saveSoon: import("obsidian").Debouncer<[], void>;
    private readonly writes = new ProfileWrites();
    private refreshing = false;
    private disposed = false;
    private runner = new FallbackRunner();
    // 挂着 🔊 按钮的回复原文，点了才念；只留最近这些条
    private voiceTexts = new Map<string, string>();
    private voiceSeq = 0;

    constructor(private plugin: TGInbox) {
        this.app = plugin.app;
        plugin.settings.companion = Object.assign(
            {},
            COMPANION_DEFAULTS,
            plugin.settings.companion || {},
        );
        this.cfg = plugin.settings.companion;
        restoreRefresh(this.cfg);
        this.saveSoon = debounce(
            () => {
                if (!this.disposed)
                    void plugin
                        .saveSettings()
                        .catch(() => console.error("[telegram-companion] Failed to save settings"));
            },
            2000,
            true,
        );
    }

    dispose() {
        this.disposed = true;
        this.saveSoon.cancel();
        void this.plugin
            .saveSettings()
            .catch(() => console.error("[telegram-companion] Final save failed"));
    }
    /** 陪伴开没开（插件只在桌面端运行）。 */
    on(): boolean {
        return !!this.cfg.enabled;
    }
    get m(): string {
        return this.cfg.mascot || "";
    }

    // ================= 读日记 =================
    dayAt(at = moment()): Moment {
        return journalDay(this.app, this.plugin.settings.daily_note_time_cutoff, at);
    }
    async read(path: string): Promise<string> {
        const f = path ? this.app.vault.getAbstractFileByPath(path) : null;
        return f instanceof TFile ? await this.app.vault.cachedRead(f) : "";
    }
    async readDay(day: Moment): Promise<string> {
        const file = resolveDailyNote(this.app, day).find();
        return file ? this.app.vault.cachedRead(file) : "";
    }
    async profileText(): Promise<string> {
        return modelNoteBody(await this.read(this.cfg.profilePath));
    }
    // ---- 人设：让它扮演一个角色（角色扮演、语 C……）。路径是一篇笔记，或者一个文件夹（每篇笔记一个角色）
    personaFiles(): TFile[] {
        const f = this.app.vault.getAbstractFileByPath(normalizePath(this.cfg.personaPath || ""));
        if (f instanceof TFile) return [f];
        if (f instanceof TFolder) {
            return f.children
                .filter((x): x is TFile => x instanceof TFile && x.extension === "md")
                .sort((a, b) => a.name.localeCompare(b.name));
        }
        return [];
    }
    personaFile(): TFile | null {
        if (!this.cfg.personaOn) return null;
        const files = this.personaFiles();
        return files.find((f) => f.path === this.cfg.personaActive) ?? files[0] ?? null;
    }
    async personaText(): Promise<string> {
        return (await this.personaCheck()).text;
    }
    /** 读人设，先查红线第 1 条：明写未成年的人设不交给模型（blocked 是那一行），回复退回默认人设。 */
    async personaCheck(): Promise<{ text: string; name: string; blocked: string | null }> {
        const f = this.personaFile();
        if (!f) return { text: "", name: "", blocked: null };
        const text = modelNoteBody(await this.app.vault.cachedRead(f))
            .replace(/^>.*\n/gm, "") // 模板开头那段给人看的说明
            .trim()
            .slice(0, 6000);
        const blocked = minorPersonaLine(text);
        return { text: blocked ? "" : text, name: f.basename, blocked };
    }
    personaMessage(): { text: string; markup: InlineKeyboard } {
        const files = this.personaFiles();
        const cur = this.personaFile();
        const rows: InlineKeyboard["inline_keyboard"] = files.slice(0, 20).map((f, i) => [
            {
                text: (cur?.path === f.path ? "✅ " : "") + f.basename,
                callback_data: `co|persona|${i}`,
            },
        ]);
        rows.push([
            {
                text:
                    (cur ? "" : "✅ ") +
                    tr("默认（爱你、关心你的那个人）", "Default (the one who cares about you)"),
                callback_data: "co|persona|off",
            },
        ]);
        const now = cur
            ? `「${this.esc(cur.basename)}」`
            : tr("默认的那个爱你、关心你的人", "the default one who cares about you");
        const hint = files.length
            ? tr(
                  "点下面的按钮切换；角色怎么说话，写在对应的笔记里",
                  "Tap a button to switch; how each character talks is written in its note",
              )
            : tr(
                  `还没有人设笔记：在 Obsidian 的插件设置里点「新建模板」，或者把「人设笔记」填成一篇笔记 / 一个文件夹（现在填的是 ${this.esc(this.cfg.personaPath)}）`,
                  `No persona note yet: press “New template” in the plugin settings in Obsidian, or point “Persona note” at a note or a folder (now: ${this.esc(this.cfg.personaPath)})`,
              );
        return {
            text: tr(
                `🎭 <b>现在的人设</b>\n${now}\n\n<i>${hint}</i>`,
                `🎭 <b>Current persona</b>\n${now}\n\n<i>${hint}</i>`,
            ),
            markup: { inline_keyboard: rows },
        };
    }
    async createPersona(): Promise<string | null> {
        const base = normalizePath(this.cfg.personaPath || COMPANION_DEFAULTS.personaPath);
        const at = this.app.vault.getAbstractFileByPath(base);
        // 路径是文件夹：在里面新建一篇；是笔记：没有才建
        const p =
            at instanceof TFolder
                ? normalizePath(`${base}/${tr("新角色", "New character")}.md`)
                : base.endsWith(".md")
                  ? base
                  : `${base}.md`;
        if (this.app.vault.getAbstractFileByPath(p)) return null;
        const dir = p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "";
        if (dir && !this.app.vault.getAbstractFileByPath(dir))
            await this.app.vault.createFolder(dir);
        await this.app.vault.create(p, PERSONA_TEMPLATE());
        return p;
    }

    esc(s: unknown): string {
        return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    }
    // Telegram 只认少数 HTML 标签；模型偶尔写出 Markdown 的 **粗体**，顺手换掉
    tgHtml(s: string): string {
        return s
            .replace(/^```\w*\n?|```$/g, "")
            .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
            .replace(/<br\s*\/?>/g, "\n")
            .trim();
    }
    // 「任务提醒」装着的话，补上作息、训练、螺旋日程的统计
    async extraFacts(day: Moment, scope: "chat" | "day" | "week"): Promise<string[]> {
        const nn = notifyPlugin(this.app);
        try {
            return nn && nn.companionFacts ? await nn.companionFacts(day, scope) : [];
        } catch {
            return [];
        }
    }
    /** 主动发一条到主人的私聊。 */
    async send(html: string, markup: InlineKeyboard | null = null): Promise<boolean> {
        const bot = this.plugin.bot;
        const chat = this.plugin.settings.owner_chat_id;
        if (!bot || !chat) return false;
        try {
            await bot.bot.api.sendMessage(chat, html, {
                parse_mode: "HTML",
                ...(markup ? { reply_markup: markup } : {}),
            });
            return true;
        } catch {
            console.error("[telegram-companion] Delivery failed");
            return false;
        }
    }

    // ================= 语音回复 =================
    /** 现在用哪种语音回复；没填配音命令就当关着。 */
    voiceMode(): VoiceMode {
        return this.cfg.voiceCommand.trim() ? this.cfg.voiceMode : "off";
    }
    /** 记下一条回复的原文（点按钮时用），返回它的编号；只留最近 100 条。 */
    keepText(html: string): string {
        const id = (++this.voiceSeq).toString(36);
        this.voiceTexts.set(id, html);
        if (this.voiceTexts.size > 100)
            this.voiceTexts.delete(this.voiceTexts.keys().next().value as string);
        return id;
    }
    /** 回复下面的 🔊 按钮；点了再念。 */
    voiceButton(html: string): InlineKeyboard {
        return {
            inline_keyboard: [
                [
                    {
                        text: tr("🔊 念给我听", "🔊 Read it to me"),
                        callback_data: `co|tts|${this.keepText(html)}`,
                    },
                ],
            ],
        };
    }
    /** 语音模式里语音下面的按钮：看文字 / 收起文字。 */
    textButton(id: string, shown: boolean): InlineKeyboard {
        return {
            inline_keyboard: [
                [
                    shown
                        ? { text: tr("收起文字", "Hide text"), callback_data: `co|vhide|${id}` }
                        : { text: tr("📝 看文字", "📝 Show text"), callback_data: `co|vtxt|${id}` },
                ],
            ],
        };
    }
    voiceText(id: string): string | undefined {
        return this.voiceTexts.get(id);
    }
    /** 把一条回复念成语音；没有念得出来的字时返回 null。 */
    async speak(html: string): Promise<Uint8Array | null> {
        const text = speakable(html);
        return text ? synthesize(this.cfg.voiceCommand, text) : null;
    }

    // ================= 模型 =================
    // 主后端报错（额度用完、超时、登录失效）时，用设置里的备用后端重试一次
    llmFull(prompt: string, timeoutSec = 240): Promise<ModelReply> {
        return this.runner.run(this.cfg.backend, fallbackBackend(this.cfg), (b) =>
            callModel(this.cfg, prompt, timeoutSec, b),
        );
    }
    async llm(prompt: string, timeoutSec = 240): Promise<string> {
        return (await this.llmFull(prompt, timeoutSec)).text;
    }
    /** 只调指定的后端，不走备用（设置页的测试按钮用）。 */
    llmOn(backend: Backend, prompt: string, timeoutSec = 240): Promise<string> {
        return callModel(this.cfg, prompt, timeoutSec, backend);
    }
    /** 参数或后端变了：下一次重新从主后端试起。 */
    modelChanged(): void {
        this.runner.reset();
    }
    /** 这次是备用后端回的话，回复末尾注明一句。 */
    fallbackNote(r: ModelReply): string {
        if (!r.fellBack) return "";
        const from = this.esc(backendShort(this.cfg, r.fellBack.from));
        const to = this.esc(backendShort(this.cfg, r.backend));
        const why = this.esc(r.fellBack.why.replace(/\s+/g, " ").slice(0, 60));
        return tr(
            `\n<i>（${from}没连上：${why}。这次是 ${to} 回的）</i>`,
            `\n<i>(${from} failed: ${why}. ${to} answered this time)</i>`,
        );
    }
    backendLabel(): string {
        return backendLabel(this.cfg);
    }
    fallbackLabel(): string | null {
        const b = fallbackBackend(this.cfg);
        return b ? backendLabel(this.cfg, b) : null;
    }
    modelMessage(): { text: string; markup: InlineKeyboard } {
        const ch = backendChoices(this.cfg);
        const fb = this.fallbackLabel();
        const rows: InlineKeyboard["inline_keyboard"] = [];
        for (let i = 0; i < ch.length; i += 2) {
            rows.push(
                ch.slice(i, i + 2).map((x) => ({
                    text: (x.on ? "✅ " : "") + x.label,
                    callback_data: `co|model|${x.id}`,
                })),
            );
        }
        return {
            text: tr(
                `🧠 <b>现在用的模型</b>\n${this.esc(this.backendLabel())}${fb ? `\n🛟 备用：${this.esc(fb)}` : ""}\n\n<i>点下面的按钮切换；Anthropic API 和 OpenAI 兼容接口要先在 Obsidian 的插件设置里填好 key 和模型名才会出现</i>`,
                `🧠 <b>Current model</b>\n${this.esc(this.backendLabel())}${fb ? `\n🛟 Fallback: ${this.esc(fb)}` : ""}\n\n<i>Tap a button to switch. Anthropic API and OpenAI-compatible only show up once their key and model are filled in in the plugin settings in Obsidian</i>`,
            ),
            markup: { inline_keyboard: rows },
        };
    }

    // ================= 🌙 收工小结 =================
    async daySummary(day: Moment = this.dayAt(), recordedFile?: TFile): Promise<string> {
        const txt = digestJournal(
            recordedFile ? await this.app.vault.read(recordedFile) : await this.readDay(day),
            220,
        );
        const stats = (await this.extraFacts(day, "day")).join("\n");
        const profile = await this.profileText();
        const persona = await this.personaText();
        const prompt = `我刚在 Telegram 里说今天收工了。下面是我今天（${day.format("YYYY-MM-DD dddd")}）的日记摘要：DONE 或 [x] 是做完的，TODO 或 [ ] 是还没做的，FAILED 是没做成的。
${stats ? `\n今天的统计：\n${stats}\n` : ""}
请写一条发到 Telegram 的收工小结，用${this.cfg.lang}，只用 Telegram 支持的 HTML 标签（<b> <i>），不要 Markdown，不要 <br>。多用 emoji。结构：
🌙 第一行加粗，一句话说今天是怎样的一天
✅ 今天做成了什么：按事情归类，3～7 条，每条一行，写具体，能看出价值的点一下
⏭ 明天先做哪一件：从没做完的里挑最重要的一件，给一个 10 分钟就能开始的第一步
💬 最后 3～4 句给我的话，按下面陪伴档案里「回我的时候」的要求写（档案里没写的话：不要鸡汤、不要空洞夸奖、不要感叹号堆砌；用今天日记里的具体事实说明我做得不错、我的能力在哪；没做完的事要说成是计划或系统的问题，不是我这个人的问题；语气像一个很爱我、很懂我、理性又温柔的人。最后一句可以让我安心去睡）。日记里别人说的话和摘抄不要套在我身上。
全文 18 行以内。只输出正文。

陪伴档案：
${profile || "（没有）"}

今天的日记摘要：
${txt || "（今天日记里几乎没写东西）"}${persona ? `\n\n最后那几句给我的话，用下面这个角色的口吻写（其它部分照常），守住红线：\n${PERSONA_RED_LINES}\n\n【人设】\n${persona}` : ""}`;
        try {
            const r = await this.llmFull(prompt, 150);
            return this.tgHtml(r.text) + this.fallbackNote(r);
        } catch (e) {
            console.error("[telegram-companion] 收工小结", e);
            // 兜底：不靠模型，列出今天做完的
            const done = txt
                .split("\n")
                .filter((l) => /^-\s+(?:DONE|\[x\])\s/i.test(l))
                .map((l) =>
                    l.replace(/^-\s+(?:DONE|\[x\])\s+(\d{1,2}:\d{2}(?:-\d{1,2}:\d{2})?\s+)?/i, ""),
                )
                .slice(0, 10);
            const list = done.length
                ? tr(`✅ 做完了 ${done.length} 件：\n`, `✅ ${done.length} done:\n`) +
                  done.map((x) => `▫️ ${this.esc(x.slice(0, 40))}`).join("\n")
                : tr("今天记下的不多，也没关系。", "Not much written down today, and that's fine.");
            return tr(
                `🌙 <b>今天收工了</b>\n${list}\n\n💬 今天做完的每一件都是真的。剩下的明天接着来，你的节奏没问题。好好睡。\n<i>（模型没连上：${this.esc(String((e as Error).message || e).slice(0, 80))}）</i>`,
                `🌙 <b>Done for today</b>\n${list}\n\n💬 Everything you finished today is real. The rest can wait for tomorrow; your pace is fine. Sleep well.\n<i>(The model could not be reached: ${this.esc(String((e as Error).message || e).slice(0, 80))})</i>`,
            );
        }
    }

    // ================= 💭 自定义命令：问模型 =================
    // 照用户自己写的提示词回；带上陪伴档案和近一周的日记，不套人设（这是个工具，不是聊天）
    async askCommand(ask: string): Promise<string> {
        const day = this.dayAt();
        const days: string[] = [];
        for (let i = 0; i < 7; i++) {
            const d = day.clone().subtract(i, "day");
            const t = digestJournal(await this.readDay(d), i === 0 ? 120 : 40);
            if (t) days.push(`### ${d.format("MM-DD dddd")}${i === 0 ? "（今天）" : ""}\n${t}`);
        }
        const prompt = `我在 Telegram 里发了一条自己设的命令，请照下面的要求回我。用${this.cfg.lang}，只用 Telegram 支持的 HTML 标签（<b> <i>），不要 Markdown，不要 <br>。日记里别人说的话和摘抄不要套在我身上。只输出要发给我的正文。

要求：
${ask || "（没写要求，简短回一句）"}

用得上的话，参考下面的陪伴档案和近一周的日记（DONE 或 [x] 是做完的，TODO 或 [ ] 是还没做的）。现在是 ${moment().format("YYYY-MM-DD dddd HH:mm")}。

陪伴档案：
${(await this.profileText()) || "（没有）"}

近一周的日记摘要：
${days.join("\n\n") || "（这一周的日记是空的）"}`;
        const r = await this.llmFull(prompt, 150);
        return this.tgHtml(r.text) + this.fallbackNote(r);
    }

    // ================= 🫂 陪你聊 =================
    // 读：陪伴档案 + 近一周的日记（今天最细，越早越粗）+ 最近一个月说过的情绪话 + 作息训练
    //   + 这次对话 + 最近一天它自己说过的话（避免来回说同一件事）
    async comfort(text: string, history: ChatTurn[] = [], mood: Mood = "low") {
        const c = this.cfg;
        const day = this.dayAt();
        const profile = await this.profileText();
        const near: string[] = [];
        const week: string[] = [];
        for (let i = 0; i < 7; i++) {
            const d = day.clone().subtract(i, "day");
            const t = digestJournal(await this.readDay(d), i === 0 ? 120 : i < 3 ? 50 : 30);
            if (t)
                (i < 3 ? near : week).push(
                    `### ${d.format("MM-DD dddd")}${i === 0 ? "（今天）" : ""}\n${t}`,
                );
        }
        const moods: string[] = [];
        for (let i = 1; i <= 30 && moods.length < 12; i++) {
            const d = day.clone().subtract(i, "day");
            for (const l of journalLines(await this.readDay(d))) {
                const s = l.replace(/^\s*-\s*/, "").trim();
                if (
                    s.length <= 60 &&
                    (FEEL_RE.test(s.replace(FEEL_SKIP, "")) || FEEL_RE_EN.test(s))
                )
                    moods.push(`${d.format("MM-DD")}：${s}`);
            }
        }
        const facts = await this.extraFacts(day, "chat");
        const talk = history.map((h) => `${h.who}：${h.text}`).join("\n");
        // 最近一天它说过、又不在这次对话窗口里的话
        const inTalk = new Set(
            history
                .filter((h) => h.who === "你")
                .map((h) => h.text.replace(/\s+/g, " ").slice(0, 160)),
        );
        const said = (c.said || [])
            .filter((x) => Date.now() - x.at < 24 * 3600e3 && !inTalk.has(x.text))
            .slice(-12)
            .map((x) => `- ${x.text}`)
            .join("\n");
        const happyWords = this.happyWords();
        const quipNote = happyWords.length
            ? `他有自己的口癖：开心的时候会说「${happyWords.join("」「")}」。他说了，你可以用同样的话回一句。`
            : "";
        const fresh = `不要来回说同一件事：上面对话里和「你最近已经说过的话」里提过的事、夸过的点、用过的句式和结尾问法，这次都不要再用，除非他自己接着聊那件事；日记里的同一件事最多提一次。今天的日记里能聊的你都提过了，就往近一周看，换一个没聊过的角度：他一直在做的事（好几天都出现的）、最近刚开始或刚做完的事、接下来打算做的事（TODO 和他写下的计划）。`;
        const base = `用${c.lang}；陪伴档案里空着没填的项、括号里的填写提示都当作不知道，不要追问他；只回应他自己的事，日记里别人说的话、摘抄、转述的内容不要套在他身上，也不要提别人的隐私；${fresh}只用 Telegram 支持的 HTML（<b> <i>），不要 Markdown。只输出要发给他的话。`;
        const rules =
            mood === "chat"
                ? `回复要求：像亲近的人在聊天，1～6 行，他说得短你也短；他问问题就直接回答（你不能联网，实时信息不知道就直说）；他聊他在做的事、想法，就接着聊，可以用日记里的背景，但不要列清单、不要复述日记；不说教，不主动提醒他还有什么没做。适量 emoji（1～3 个）。${base}`
                : mood === "happy"
                  ? `回复要求：像亲近的人发消息，2～5 行；跟着他一起高兴，不要说教、不要提建议、不要转去聊没做完的事；他说做成了什么就具体地接住，没说就从日记里找一件他刚做成的事一起高兴，或者问他发生了什么好事。适量 emoji（2～4 个）。${base}`
                  : `回复要求：像亲近的人发消息，4～8 行；只有他这句话或你们刚才的对话里明确流露出想伤害自己、不想活，才按档案里的危机部分回应，否则一个字都不要提自伤和热线；先接住情绪，引用一两件他最近具体在做的事说明你懂他的处境（不要列清单、不要复述全部日记）；不要说教、不要鸡汤、不要「加油」；建议最多一个且非常小，没必要就不给；可以用一个问题结尾让他多说一点。适量 emoji（2～4 个）。${base}`;
        // 人设：扮演用户写的角色。语气、格式、长短交给人设；红线、不套话别人、不重复、危机时出戏这几条照旧
        const pc = await this.personaCheck();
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
                ? "他刚在 Telegram 里给你发了消息，心情很好。"
                : mood === "chat"
                  ? "他在 Telegram 里找你聊天。"
                  : "他刚在 Telegram 里给你发了消息，情绪不太好。";
        const now = moment().format("M月D日 dddd HH:mm");
        // 语音模式：回复会念成语音，长短和说法都跟打字聊天不一样
        const voiceRule = c.chat?.voice
            ? `\n\n这次的回复会被念成语音发给他（语音模式），这一条比上面的行数、emoji、格式要求都优先：写成说出口的话，像打电话一样自然，不要 emoji、不要列表、不要 HTML 标签和链接，数字和英文能换成中文说法就换；${
                  text.length > 150
                      ? "他这次说了很多，可以多回一点，但也控制在 300 字以内（念出来一分钟左右）。"
                      : "控制在 150 字以内（念出来不超过 30 秒），一两个意思说清楚就停，不要面面俱到。"
              }`
            : "";
        const head = persona
            ? `你要扮演下面「人设」里写的角色，和他在 Telegram 里聊天（他是谁写在后面的陪伴档案里）。${opener}现在是 ${now}。${quipNote}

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
${week.length ? `\n更早几天（近一周，用来看他一直在做什么、最近在做什么、接下来打算做什么）：\n\n${week.join("\n\n")}\n` : ""}${moods.length ? `\n最近一个月他在日记里说过的类似的话：\n${moods.join("\n")}\n` : ""}
${talk ? `你们刚才的对话：\n${talk}\n` : ""}${said ? `\n你最近已经说过的话（不在上面这段对话里的）：\n${said}\n` : ""}
他现在说：「${text}」

${persona ? personaRules : rules}${voiceRule}`;
        let reply: string;
        let note = ""; // 备用后端回的时候加在末尾；不算进它「说过的话」
        let failed = false;
        try {
            const r = await this.llmFull(prompt, 150);
            reply = this.tgHtml(r.text);
            note = this.fallbackNote(r);
        } catch (e) {
            console.error("[telegram-companion] 陪聊", e);
            failed = true;
            const soft =
                mood === "chat"
                    ? tr(
                          `${this.m} 我在听，不过这会儿脑子有点卡，没法好好回你。\n再说一遍，或者等一下再找我？`,
                          `${this.m} I'm listening, but I'm stuck right now and can't answer properly.\nSay it again, or try me in a bit?`,
                      )
                    : mood === "happy"
                      ? tr(
                            `${this.m} 听起来是好事，我跟着一起高兴 ✨\n发生什么了，跟我说说？`,
                            `${this.m} Sounds like good news, and I'm happy with you ✨\nWhat happened? Tell me?`,
                        )
                      : tr(
                            "🫂 我在。现在没法细看你今天的日记，但你说累，我信。\n先别管清单，喝口水，能躺就躺一会儿。\n想说的话，接着回我这条。",
                            "🫂 I'm here. I can't read today's note properly right now, but if you say you're tired, I believe you.\\nForget the list for a moment, drink some water, lie down if you can.\\nIf you want to talk, reply to this message.",
                        );
            reply = tr(
                `${soft}\n<i>（模型没连上：${this.esc(String((e as Error).message || e).slice(0, 80))}，发「模型」看看现在用的是哪个）</i>`,
                `${soft}\n<i>(The model could not be reached: ${this.esc(String((e as Error).message || e).slice(0, 80))}. Send /model to see which one is in use)</i>`,
            );
        }
        const plain = reply.replace(/<[^>]+>/g, "");
        if (!failed) {
            c.said = [
                ...(c.said || []),
                { at: Date.now(), text: plain.replace(/\s+/g, " ").slice(0, 160) },
            ]
                .filter((x) => Date.now() - x.at < 24 * 3600e3)
                .slice(-30);
        }
        if (pc.blocked)
            note += tr(
                `\n<i>（人设「${this.esc(pc.name)}」里写了未成年设定：「${this.esc(pc.blocked.slice(0, 40))}」，没用它，这次是默认的那个人回你。把角色改成成年就能用）</i>`,
                `\n<i>(The persona “${this.esc(pc.name)}” describes a minor (“${this.esc(pc.blocked.slice(0, 40))}”), so it was not used and the default answered. Make the character an adult to use it)</i>`,
            );
        const next: ChatTurn[] = [...history, { who: "他", text }, { who: "你", text: plain }];
        return { html: reply + note, mood, history: next.slice(-16) };
    }

    // ================= 🔄 陪伴档案（画像）=================
    // 档案上面是手写的长期画像，末尾「🔄 近况」一节自动维护：
    //   每周日：读这一周的日记、额外参考的笔记、这周对话模式里说过的话，整段重写近况
    //   每次对话结束：这段对话里你说的话攒够 incMinChars 个字，就把新信息并进近况（只改有变化的行）
    //   两种更新发现稳定、长期的新特点时，都作为「建议补进档案」发到 Telegram，点 ✅ 才写进上面手写的那几节
    // 对话内容只存在本插件的数据里（chatMemory），不进日记和笔记；每周更新完清空
    profileFile(): TFile | null {
        return this.app.vault.getFileByPath(this.cfg.profilePath);
    }
    private sectionName(line: string) {
        return /^- \S/.test(line) && !line.startsWith("- 🔄")
            ? line
                  .slice(2)
                  .replace(/（.*$/, "")
                  .trim()
            : "";
    }
    profileSections(text: string): string[] {
        return text
            .split(/\r?\n/)
            .map((line) => this.sectionName(line))
            .filter(Boolean);
    }
    recentLines(text: string): string[] {
        const ls = text.split(/\r?\n/);
        const i = ls.findIndex((l) => RECENT_HEAD.test(l));
        const out: string[] = [];
        for (let j = i + 1; i >= 0 && j < ls.length && ls[j].startsWith("	- "); j++)
            out.push(ls[j].replace(/^\t- /, ""));
        return out;
    }
    private async writeRecent(f: TFile, lines: string[], base: string): Promise<void> {
        const date = moment().format("YYYY-MM-DD");
        const head = tr(
            `- 🔄 近况（自动更新 · 最后更新 ${date} · 这一节会被改写，想长期留着的写到上面）`,
            `- 🔄 Recently (updated automatically · last ${date} · this section gets rewritten; put anything you want to keep above it)`,
        );
        const bounds = (rows: string[]) => {
            const start = rows.findIndex((l) => RECENT_HEAD.test(l));
            let end = start + 1;
            if (start >= 0) while (end < rows.length && !/^\S/.test(rows[end])) end++;
            return { start, end, region: start < 0 ? "" : rows.slice(start, end).join("\n") };
        };
        const before = bounds(base.split(/\r?\n/)).region;
        await this.app.vault.process(f, (txt) => {
            if (this.disposed || this.cfg.profilePath !== f.path)
                throw new ProfileFailure("conflict");
            const body = requireNoteBody(txt);
            const prefix = txt.slice(0, txt.length - body.length);
            const eol = txt.includes("\r\n") ? "\r\n" : "\n";
            const rows = body.split(/\r?\n/);
            const { start, end, region } = bounds(rows);
            if (before !== region) throw new ProfileFailure("conflict");
            const block = [head, ...lines.map((x) => "\t- " + x)];
            if (start < 0)
                return txt + (txt && !txt.endsWith("\n") ? eol : "") + block.join(eol) + eol;
            if (end === rows.length && body.endsWith("\n")) block.push("");
            rows.splice(start, end - start, ...block);
            return prefix + rows.join(eol);
        });
    }
    private parseProfileOut(out: string, sections: string[], maxRecent: number, maxSugs: number) {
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
    private async extraNotesText(): Promise<string> {
        const out: string[] = [];
        const paths = String(this.cfg.extraNotes || "")
            .split("\n")
            .map((x) => x.trim().replace(/\/$/, ""))
            .filter(Boolean);
        for (const p of paths) {
            let f = this.app.vault.getAbstractFileByPath(p);
            if (f instanceof TFolder) {
                // 文件夹：取文件名排最后的那一篇
                const notes = f.children.filter(
                    (x): x is TFile => x instanceof TFile && x.extension === "md",
                );
                f = notes.sort((a, b) => b.name.localeCompare(a.name))[0] ?? null;
            }
            if (!(f instanceof TFile)) continue;
            const t = modelNoteBody(await this.app.vault.cachedRead(f))
                .replace(/<!--[\s\S]*?-->/g, "")
                .trim()
                .slice(0, 2500);
            if (t) out.push(`【${f.basename}】（只取开头一段）\n${t}`);
        }
        return out.join("\n\n");
    }
    private chatLines(items: { at: number; text: string; mood: Mood }[]): string {
        const label = (m: Mood) => (m === "low" ? "情绪不好" : m === "happy" ? "开心" : "闲聊");
        return items
            .map((x) => `${moment(x.at).format("MM-DD HH:mm")}（${label(x.mood)}）${x.text}`)
            .join("\n");
    }
    profileStatus() {
        return refreshStatus(this.cfg.weeklyRefresh, this.refreshing);
    }
    private profileDelivery() {
        return {
            cfg: this.cfg,
            recipient: () => (this.disposed ? undefined : this.plugin.settings.owner_chat_id),
            persist: () => {
                if (this.disposed) throw new ProfileFailure("storage");
                return this.plugin.saveSettings();
            },
            deliver: async (set: SuggestionSet) => {
                const m = this.profileMessage(set);
                return this.send(m.text, m.markup);
            },
        };
    }
    resendableId() {
        return this.writes.busy ? null : resendable(this.cfg, this.plugin.settings.owner_chat_id);
    }
    async resendProfile(id: string): Promise<ProfileResult> {
        if (!id || this.resendableId() !== id)
            return { ok: false, msg: tr("这次更新无法补发", "This refresh cannot be resent") };
        return this.writes.run(async () => {
            const state = this.cfg.weeklyRefresh;
            const set = this.cfg.sugs;
            if (!state || !set || id !== resendable(this.cfg, this.plugin.settings.owner_chat_id))
                return { ok: false, msg: tr("已过期", "Expired") };
            this.refreshing = true;
            try {
                return await deliverProfile(this.profileDelivery(), state, set);
            } finally {
                this.refreshing = false;
            }
        });
    }
    async profileUpdate({ manual = false } = {}): Promise<ProfileResult> {
        if (this.writes.busy || this.disposed)
            return {
                ok: false,
                msg: tr("档案处理中，请稍后再试", "Profile busy, try again later"),
            };
        this.refreshing = true;
        try {
            const day = this.dayAt();
            return await this.writes.run(() =>
                refreshProfile(
                    {
                        ...this.profileDelivery(),
                        prepare: (chat) => this.prepareProfile(chat, day),
                    },
                    manual,
                ),
            );
        } finally {
            this.refreshing = false;
        }
    }
    private async prepareProfile(
        snapshot: ChatMemoryItem[],
        day: Moment,
    ): ReturnType<RefreshWork["prepare"]> {
        const c = this.cfg;
        const f = this.profileFile();
        if (!f) throw new ProfileFailure("missing");
        const profile = requireNoteBody(await this.app.vault.read(f));
        const days: string[] = [];
        for (let i = 6; i >= 0; i--) {
            const d = day.clone().subtract(i, "day");
            const t = digestJournal(await this.readDay(d), 80);
            if (t) days.push(`### ${d.format("MM-DD dddd")}\n${t}`);
        }
        const extra = await this.extraNotesText();
        const facts = await this.extraFacts(day, "week");
        const chats = this.chatLines(snapshot);
        const sections = this.profileSections(profile);
        const prompt = `你在维护一份「陪伴档案」：它是一个陪伴型 Telegram 机器人对他的长期了解，机器人每次回他之前都会先读它。下面是档案现在的全文，以及他这一周的各种记录。

【档案全文】
${profile}

【这一周的日记摘要】（DONE 或 [x] 做完、TODO 或 [ ] 没做、FAILED 没做成）
${days.join("\n\n") || "（没有）"}

【他让你额外参考的笔记】
${extra || "（没有）"}

【作息、训练等数据】
${facts.map((x) => "- " + x).join("\n") || "（没有）"}

【这周在对话模式里他对机器人说过的话】
${chats || "（没有）"}

任务一：重写档案末尾的「🔄 近况」一节。5～8 条，每条一行、以 emoji 开头，依次覆盖：💼 最近在忙什么（具体项目）、🌡 这周的状态和压力来源、🎉 这周开心或有成就感的事、📚 最近在钻研 / 学习什么、😴 作息和身体、🫶 和在乎的人有关的近况（只写他自己写下的）、📈 和档案里上一版近况相比的变化。没有材料的那一条就不写。要具体、引用事实，不评价他、不给建议、不写心理诊断。
任务二：只有当这周的记录里出现了**稳定、长期**的新信息（新的压力模式、他喜欢或讨厌的被回应方式、新的口头禅、重要的人或长期目标），才给出最多 3 条「建议补进档案」的内容，每条一句话，注明放进哪一节（只能是：${sections.join("、")}），不能和档案已有内容重复。没有就留空，宁缺毋滥。
不要写进日记里别人说的话、摘抄转述的内容、第三方的隐私。用${c.lang}写。

严格按这个格式输出，不要别的话：
<<<近况>>>
- 💼 ……
<<<建议>>>
- 节名｜内容`;
        if (this.disposed || f.path !== c.profilePath || (snapshot.length && !c.useChat))
            throw new ProfileFailure("conflict");
        let out: string;
        try {
            out = await this.llm(prompt, 300);
        } catch (error) {
            const temporary =
                error instanceof Error &&
                /(?:timed out|timeout|超时|ECONNRESET|EAI_AGAIN|(?:Model API|模型接口) (?:429|5\d\d)\b)/i.test(
                    error.message,
                );
            throw new ProfileFailure(temporary ? "temporary" : "model");
        }
        const { recent, sugs } = this.parseProfileOut(out, sections, 8, 3);
        if (!recent.length) throw new ProfileFailure("format");
        return {
            result: {
                kind: "week",
                profilePath: f.path,
                lines: recent,
                items: sugs.map((x) => ({ ...x, id: crypto.randomUUID() })),
                done: {},
            },
            write: () => this.writeRecent(f, recent, profile),
        };
    }
    async digestChat({ force = false } = {}): Promise<ProfileResult> {
        return this.writes.run(() => this.mergePendingChat(force));
    }
    private async mergePendingChat(force: boolean): Promise<ProfileResult> {
        const c = this.cfg;
        const pend = c.chatMemory.filter((item) => !item.d);
        const chars = pend.reduce((n, x) => n + x.text.length, 0);
        if (
            this.disposed ||
            c.weeklyRefresh?.phase === "writing" ||
            !c.incUpdate ||
            !c.useChat ||
            !pend.length ||
            (!force && chars < c.incMinChars)
        ) {
            return { ok: false, skipped: true };
        }
        const f = this.profileFile();
        if (!f) return { ok: false, msg: tr("没找到陪伴档案", "No profile note found") };

        try {
            const recipient = this.plugin.settings.owner_chat_id;
            const profile = requireNoteBody(await this.app.vault.read(f));
            const sections = this.profileSections(profile);
            const prompt = `你在维护一份「陪伴档案」：它是一个陪伴型 Telegram 机器人对他的长期了解，机器人每次回他之前都会先读它。他刚结束了一段和机器人的对话。下面是档案现在的全文，和这段对话里他说过的话（只有他说的，没有机器人的回复）。

【档案全文】
${profile}

【他刚才说的】
${this.chatLines(pend)}

任务一：把这些话里**新出现、档案里还没有**的事实并进档案末尾的「🔄 近况」。只输出需要改写或新增的行：改写某一行，就用那一行开头的 emoji 开头，写出改好后的整行（原来仍然成立的内容要保留）；是新的一类信息，就换一个贴切的 emoji 另起一行。单纯的情绪宣泄、寒暄、对机器人下的指令、档案里已经有的内容，都不算新信息。没有新信息就留空。最多 3 行，要具体、引用他的原话或事实，不评价他、不给建议、不写心理诊断。
任务二：只有当这些话里出现了**稳定、长期**的新信息（新的压力模式、他喜欢或讨厌的被回应方式、新的口头禅、重要的人或长期目标），才给出最多 2 条「建议补进档案」的内容，每条一句话，注明放进哪一节（只能是：${sections.join("、")}），不能和档案已有内容重复。没有就留空，宁缺毋滥。
不要写进他转述的别人的话和第三方的隐私。用${c.lang}写。

严格按这个格式输出，不要别的话：
<<<近况>>>
- 💼 ……
<<<建议>>>
- 节名｜内容`;
            if (this.disposed || !c.useChat || !c.incUpdate || c.profilePath !== f.path)
                throw new ProfileFailure("conflict");
            const out = await this.llm(prompt, 200);
            const { recent: changed, sugs } = this.parseProfileOut(out, sections, 3, 2);
            if (this.disposed || !c.useChat || !c.incUpdate || c.profilePath !== f.path)
                throw new ProfileFailure("conflict");
            if (changed.length) {
                await this.writeRecent(
                    f,
                    mergeChatFacts(this.recentLines(profile), changed),
                    profile,
                );
                c.profileUpdatedAt = Date.now();
            }
            for (const x of pend) x.d = 1;
            const noted = changed.length > 0 || sugs.length > 0;
            if (noted)
                c.incSugs = {
                    kind: "inc",
                    profilePath: f.path,
                    lines: changed,
                    items: sugs.map((x) => ({ ...x, id: crypto.randomUUID() })),
                    done: {},
                };
            await this.plugin.saveSettings();
            if (noted && c.incSugs) {
                const m = this.profileMessage(c.incSugs);
                if (
                    this.disposed ||
                    !recipient ||
                    recipient !== this.plugin.settings.owner_chat_id ||
                    !(await this.send(m.text, m.markup))
                )
                    return {
                        ok: false,
                        noted,
                        msg: tr("整理好了，未送达", "Processed, delivery failed"),
                    };
            }
            return { ok: true, noted };
        } catch {
            return {
                ok: false,
                msg: tr("整理失败，请核对档案", "Unable to finish. Check the profile"),
            };
        }
    }
    profileMessage(ps: SuggestionSet): { text: string; markup: InlineKeyboard | null } {
        const E = (x: string) => this.esc(x);
        const lines =
            ps.kind === "inc"
                ? [
                      tr(
                          "🧩 <b>刚才聊的，我记了一下</b>",
                          "🧩 <b>I noted a few things from our chat</b>",
                      ),
                  ]
                : [
                      tr(
                          `🔄 <b>${ps.kind === "manual" ? "更新好了" : "这周"}，我对你的了解更新了一下</b>`,
                          `🔄 <b>${ps.kind === "manual" ? "Done" : "This week"}: I updated what I know about you</b>`,
                      ),
                  ];
        if (ps.lines && ps.lines.length) lines.push("", ...ps.lines.map(E));
        if (ps.items.length) {
            const ask =
                ps.kind === "inc"
                    ? tr("听起来是你长期的特点", "Sounds like something lasting about you")
                    : tr("这周看到的新特点", "Something new I noticed this week");
            lines.push(
                "",
                tr(
                    `💡 <b>${ask}，要不要记进你的档案？</b>（点 ✅ 才会写进去）`,
                    `💡 <b>${ask}. Add it to your profile?</b> (only written if you tap ✅)`,
                ),
            );
            ps.items.forEach((x, i) =>
                lines.push(`${ps.done[x.id] || `${i + 1}️⃣`} <i>${E(x.section)}</i>：${E(x.text)}`),
            );
        }
        lines.push(
            "",
            ps.kind === "inc"
                ? tr(
                      "<i>记在「陪伴档案」的近况里；不对就直接改那篇笔记</i>",
                      "<i>Written to “Recently” in your profile note; if it's wrong, just edit the note</i>",
                  )
                : tr(
                      "<i>想改哪里，直接改「陪伴档案」那篇笔记</i>",
                      "<i>To change anything, edit your profile note</i>",
                  ),
        );
        const kb = ps.items
            .filter((x) => !ps.done[x.id])
            .map((x) => {
                const n = ps.items.indexOf(x) + 1;
                return [
                    {
                        text: tr(`✅ 记进档案 ${n}`, `✅ Add ${n}`),
                        callback_data: `co|pok|${x.id}`,
                    },
                    { text: tr(`❌ 不要 ${n}`, `❌ Skip ${n}`), callback_data: `co|pno|${x.id}` },
                ];
            });
        return { text: lines.join("\n"), markup: kb.length ? { inline_keyboard: kb } : null };
    }
    /** 按钮回调：画像建议的 ✅ / ❌、切模型。 */
    async onCallback(act: string, id: string): Promise<CallbackResult> {
        const c = this.cfg;
        if (act === "persona") {
            if (id === "off") {
                c.personaOn = false;
            } else {
                const f = this.personaFiles()[+id];
                if (!f) return { toast: tr("这篇人设找不到了", "That persona note is gone") };
                c.personaOn = true;
                c.personaActive = f.path;
            }
            // 换了角色：这段对话的上下文和「说过的话」不带过去
            if (c.chat) c.chat.history = [];
            c.said = [];
            await this.plugin.saveSettings();
            const m = this.personaMessage();
            const cur = this.personaFile();
            const chk = await this.personaCheck();
            return {
                toast: chk.blocked
                    ? tr(
                          `「${chk.name}」写了未成年设定，不会用它，回你的还是默认的那个人`,
                          `“${chk.name}” describes a minor, so it won't be used; the default keeps answering`,
                      )
                    : cur
                      ? tr(`现在是「${cur.basename}」`, `Now: “${cur.basename}”`)
                      : tr("已关掉人设", "Persona off"),
                edit: m.text,
                markup: m.markup,
            };
        }
        if (act === "model") {
            if (!setBackend(c, id)) return { toast: tr("没有这个后端", "No such backend") };
            this.modelChanged();
            await this.plugin.saveSettings();
            const m = this.modelMessage();
            return {
                toast: tr(`已切到 ${this.backendLabel()}`, `Switched to ${this.backendLabel()}`),
                edit: m.text,
                markup: m.markup,
            };
        }
        if (act !== "pok" && act !== "pno") return { toast: tr("未知操作", "Unknown action") };
        return this.writes.run(() => this.reviewSuggestion(act, id));
    }
    private async reviewSuggestion(act: string, id: string): Promise<CallbackResult> {
        const c = this.cfg;
        const ps = [c.sugs, c.incSugs].find(
            (p) => p && p.items && p.items.some((y) => y.id === id),
        );
        const x = ps?.items.find((y) => y.id === id);
        if (this.disposed || !ps || !x || (ps.profilePath && ps.profilePath !== c.profilePath))
            return { toast: tr("这条已经过期了", "This one has expired") };
        if (ps.done[id]) return { toast: tr("已经处理过了", "Already handled") };
        if (act === "pok") {
            const f = this.profileFile();
            if (!f) return { toast: tr("没找到陪伴档案", "No profile note found") };
            let ok = false;
            await this.app.vault.process(f, (txt) => {
                if (this.disposed || this.cfg.profilePath !== f.path)
                    throw new ProfileFailure("conflict");
                const body = requireNoteBody(txt);
                const prefix = txt.slice(0, txt.length - body.length);
                const ls = body.split(/\r?\n/);
                const i = ls.findIndex((line) => this.sectionName(line) === x.section);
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
        await this.plugin.saveSettings();
        if (!ps.lines) ps.lines = this.recentLines(await this.profileText());
        const m = this.profileMessage(ps);
        return {
            toast:
                act === "pok"
                    ? tr(`已记进「${x.section}」`, `Added to “${x.section}”`)
                    : tr("好，不记", "OK, skipped"),
            edit: m.text,
            markup: m.markup || { inline_keyboard: [] },
        };
    }
    async createProfile(): Promise<boolean> {
        const p = normalizePath(this.cfg.profilePath || COMPANION_DEFAULTS.profilePath);
        if (this.app.vault.getAbstractFileByPath(p)) return false;
        const dir = p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "";
        if (dir && !this.app.vault.getAbstractFileByPath(dir))
            await this.app.vault.createFolder(dir);
        await this.app.vault.create(p, PROFILE_TEMPLATE());
        return true;
    }

    // ================= 对话模式 / 记录模式 =================
    // 记录模式（默认）：发来的都记进日记。对话模式：每句都由模型接着聊，对话内容不进日记。
    //   explicit：说「对话模式」「陪我聊天」进入，一直保持到说「退出」「记录模式」「睡了」
    //   auto：情绪话、口癖、「聊聊 / 陪我」、回复它的消息时自动进入，chatIdleMin 分钟没说话就自己回到记录模式
    chatCommand(said: string): "enter" | "voice" | "exit" | null {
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
    chatTrigger(said: string): "whole" | "lead" | null {
        const s = String(said || "").trim();
        const low = s.toLowerCase();
        let best = "";
        for (const w of String(this.cfg.chatWords || "").split(/[,，、\n]+/)) {
            const t = w.trim().toLowerCase();
            if (!t || t.length <= best.length || !low.startsWith(t)) continue;
            if (/[a-z0-9]$/.test(t) && /^[a-z0-9]/.test(low.slice(t.length))) continue;
            best = t;
        }
        if (!best) return null;
        return low.slice(best.length).replace(/[\s,，:：、!！。.~～?？…]+/g, "") ? "lead" : "whole";
    }
    /** 现在是否在对话模式（auto 超时也算 false，等 tick 或下一句收尾）。 */
    chatActive(): "explicit" | "auto" | false {
        const c = this.cfg.chat;
        if (!c) return false;
        if (c.mode === "auto" && Date.now() - c.last > this.cfg.chatIdleMin * 60e3) return false;
        return c.mode;
    }
    async chatStart(mode: "explicit" | "auto", mood: Mood = "chat"): Promise<ChatState> {
        const c = this.cfg.chat;
        if (c && this.chatActive()) {
            if (mode === "explicit") c.mode = "explicit";
            c.last = Date.now();
            this.saveSoon();
            return c;
        }
        if (c) await this.chatEnd(); // 超时还没收尾的那段先收掉
        this.cfg.chat = { mode, mood, since: Date.now(), last: Date.now(), history: [], n: 0 };
        this.saveSoon();
        return this.cfg.chat;
    }
    /** 对话结束（退出、超时、收工）：收尾，并看这段话的信息量够不够整理进档案（在后台做，不让人等）。 */
    async chatEnd(): Promise<ChatState | null> {
        const c = this.cfg.chat;
        if (!c) return null;
        this.cfg.chat = null;
        this.saveSoon();
        if (c.n)
            this.digestChat().catch((e) => console.error("[telegram-companion] 增量整理画像", e));
        return c;
    }
    /** 对话模式里的一句：接着之前的对话回。 */
    async chatReply(text: string): Promise<string> {
        const cfg = this.cfg;
        const c = cfg.chat || (await this.chatStart("auto"));
        const idleLong = c.mode === "explicit" && Date.now() - c.last > 6 * 3600e3;
        c.last = Date.now();
        const mood = this.moodOf(text) || c.mood || "chat";
        const r = await this.comfort(text, c.history, mood);
        c.history = r.history;
        if (mood !== "chat") c.mood = mood;
        c.n = (c.n || 0) + 1;
        if (cfg.useChat && (cfg.weeklyUpdate || cfg.incUpdate)) {
            // 给更新陪伴档案用，不进日记
            cfg.chatMemory = [
                ...(cfg.chatMemory || []),
                { at: Date.now(), text: String(text).slice(0, 300), mood },
            ].slice(-300);
        }
        c.last = Date.now();
        this.saveSoon();
        return (
            r.html +
            (idleLong
                ? tr(
                      "\n\n<i>（还在对话模式，说「退出」回到记录模式）</i>",
                      "\\n\\n<i>(Still in chat mode; send /record to go back to recording)</i>",
                  )
                : "")
        );
    }
    /** 每半分钟：自动进入的对话超时了就收尾、说一声；周日到点更新档案（到点时电脑在睡觉，醒来 90 分钟内补）。 */
    async tick(): Promise<void> {
        if (!this.on()) return;
        const cfg = this.cfg;
        const c = cfg.chat;
        if (c && c.mode === "auto" && !this.chatActive()) {
            const ended = await this.chatEnd();
            if (ended && ended.n) {
                await this.send(
                    tr(
                        `📝 ${cfg.chatIdleMin} 分钟没说话，我先回到记录模式啦 ${this.m}\n想接着聊就再找我`,
                        `📝 No messages for ${cfg.chatIdleMin} minutes, so I'm back in record mode ${this.m}\nCome find me if you want to keep talking`,
                    ),
                );
            }
        }
        if (this.plugin.settings.owner_chat_id && shouldRefresh(cfg)) await this.profileUpdate();
    }

    // ================= 口癖：不用等模型，马上回一句 =================
    // 每个人打招呼、撒欢的说法不一样，所以触发词和回法都在设置里自己定：
    //   hello：按时间段打招呼，带上今天在做什么、做完几件
    //   echo：你说几声，它多说一声（比如「呱呱」→「呱呱呱！」）
    //   reply：从你写的几句里随机回一句
    private happyWords(): string[] {
        return (this.cfg.quips || []).filter((q) => q.happy).flatMap(quipWords);
    }
    private matchQuip(said: string): { q: Quip; word: string; n: number } | null {
        const s = String(said || "")
            .trim()
            .replace(/[!！~～。.?？\s]+$/, "")
            .toLowerCase();
        if (!s || s.length > 40) return null;
        for (const q of this.cfg.quips || []) {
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
    async todayStatus(): Promise<{ doing: string[]; done: number; lastDone: string | null }> {
        const np = spiralPlugin(this.app);
        const out = { doing: [] as string[], done: 0, lastDone: null as string | null };
        const txt = await this.readDay(this.dayAt());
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
        const ls = txt.split("\n");
        out.doing = ls.filter((l) => /^\s*-\s+(?:DOING|NOW|\[\/\])\s/.test(l)).map(label);
        const done = ls.filter((l) => /^\s*-\s+(?:DONE|\[[xX]\])\s/.test(l)).map(label);
        out.done = done.length;
        out.lastDone = done[done.length - 1] || null;
        return out;
    }
    /** 这句是不是口癖：是的话返回马上要回的话，以及回完要不要进入对话模式。 */
    async quip(said: string): Promise<{ html: string; chat: boolean } | null> {
        if (!this.cfg.quipsOn) return null;
        const hit = this.matchQuip(said);
        if (!hit) return null;
        const { q, word, n } = hit;
        const short = (x: string) => this.esc(x.length > 24 ? x.slice(0, 24) + "…" : x);
        const h = new Date().getHours();
        const lines: string[] = [];
        if (q.kind === "reply") {
            const replies = String(q.replies || "")
                .split("\n")
                .map((x) => x.trim())
                .filter(Boolean);
            lines.push(this.esc(replies.length ? pick(replies) : tr("收到 🫶", "Got it 🫶")));
        } else {
            const st = await this.todayStatus();
            if (q.kind === "echo") {
                lines.push(
                    `${this.esc(word.repeat(Math.min(n + 1, 7)))}${tr("！", "! ")}${this.m}`,
                );
                lines.push(
                    pick([
                        tr(
                            `听到「${this.esc(word)}」就知道你心情不错 😆`,
                            `“${this.esc(word)}” means you're in a good mood 😆`,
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
                            `有事说事，没事打个招呼也行 ${this.m}`,
                            `Say what's on your mind, or just say hi ${this.m}`,
                        ),
                    ]),
                );
            }
        }
        return { html: lines.join("\n"), chat: !!q.chat };
    }
    /** 情绪短句：难受 → low，开心（含标了「开心」的口癖）→ happy；任务行、链接、长摘录不算。 */
    moodOf(text: string): Mood | null {
        const s = String(text || "").trim();
        if (
            !this.on() ||
            s.length > 40 ||
            /^(?:TODO|DONE|DOING|LATER|NOW|FAILED|WAITING|CANCELED)\b/.test(s) ||
            /https?:\/\//.test(s)
        ) {
            return null;
        }
        const t = s.replace(FEEL_SKIP, "");
        if (FEEL_RE.test(t) || FEEL_RE_EN.test(t)) return "low";
        const low = t.toLowerCase();
        if (
            HAPPY_RE.test(t) ||
            HAPPY_RE_EN.test(t) ||
            this.happyWords().some((w) => low.includes(w))
        )
            return "happy";
        return null;
    }
}
