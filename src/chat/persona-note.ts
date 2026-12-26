import { COMPANION_DEFAULTS, type CompanionSettings } from "../settings/companion-settings";
import { minorPersonaLine } from "./persona-safety";
import { modelNoteBody } from "../journal/markdown-frontmatter";
import { tr } from "../localization/select-interface-language";
import { type App, TFolder, TFile, normalizePath } from "obsidian";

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

const PERSONA_TEMPLATE = (): string => tr(PERSONA_TEMPLATE_ZH, PERSONA_TEMPLATE_EN);
export class PersonaNote {
    constructor(
        private app: App,
        private cfg: CompanionSettings,
    ) {}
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
}
