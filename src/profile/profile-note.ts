import type { CompanionSettings } from "../settings/companion-settings";
import { requireNoteBody, modelNoteBody } from "../journal/markdown-frontmatter";
import { ProfileFailure } from "./refresh-profile";
import { tr } from "../localization/select-interface-language";
import { type App, type TFile, normalizePath, moment } from "obsidian";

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

const PROFILE_TEMPLATE = (): string => tr(PROFILE_TEMPLATE_ZH, PROFILE_TEMPLATE_EN);
export const defaultProfilePath = (): string => tr("陪伴档案.md", "Companion profile.md");
/** The auto-maintained last section of the profile; the Chinese and English headings both count. */
const RECENT_HEAD = /^- 🔄 (近况|Recently)/;
export class ProfileNote {
    constructor(
        private app: App,
        private cfg: CompanionSettings,
        private disposed: () => boolean,
    ) {}
    async read(path: string): Promise<string> {
        const f = path ? this.app.vault.getFileByPath(path) : null;
        return f ? await this.app.vault.cachedRead(f) : "";
    }
    async profileText(): Promise<string> {
        return modelNoteBody(await this.read(this.cfg.profilePath));
    }
    profileFile(): TFile | null {
        return this.app.vault.getFileByPath(this.cfg.profilePath);
    }
    sectionName(line: string) {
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
    async writeRecent(f: TFile, lines: string[], base: string): Promise<void> {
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
            if (this.disposed() || this.cfg.profilePath !== f.path)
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
    async createProfile(): Promise<boolean> {
        const p = normalizePath(this.cfg.profilePath || defaultProfilePath());
        if (this.app.vault.getAbstractFileByPath(p)) return false;
        const dir = p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "";
        if (dir && !this.app.vault.getAbstractFileByPath(dir))
            await this.app.vault.createFolder(dir);
        await this.app.vault.create(p, PROFILE_TEMPLATE());
        return true;
    }
}
