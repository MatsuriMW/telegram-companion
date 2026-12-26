import type { CompanionControls } from "./companion-controls";
import type { Quip } from "./companion-settings";
import { tr } from "../localization/select-interface-language";
import { Setting, Notice } from "obsidian";

const QUIP_KINDS: Record<Quip["kind"], string> = {
    hello: tr("打招呼（带上今天在做什么）", "Greeting (mentions what you're doing today)"),
    echo: tr("跟着说（你说几声，它多说一声）", "Echo (says it back once more than you did)"),
    reply: tr("回我写的话（随机一句）", "A random line from my list"),
};

export function renderChatOptions({
    containerEl,
    plugin,
    redraw,
    co,
    cc,
    save,
    toggle,
    text,
    num,
}: CompanionControls) {
    // ---- 陪伴
    new Setting(containerEl).setName(tr("陪伴", "Companion")).setHeading();
    toggle(
        tr("开启陪伴", "Turn on the companion"),
        tr(
            "关掉以后它只是一个收件箱：发什么记什么，不聊天、不读日记、不调模型",
            "When off it is only an inbox: it saves what you send, and doesn't chat, read your notes or call a model",
        ),
        "enabled",
    );
    new Setting(containerEl)
        .setName(tr("陪伴档案笔记", "Profile note"))
        .setDesc(
            tr(
                "写着「我是谁、累的时候是因为什么、怎么回我」，每次回你之前都会先读；改它就能改回复的方式",
                "Says who you are, what wears you out and how you want to be answered. It is read before every reply; edit it to change how the bot answers",
            ),
        )
        .addText((t) =>
            t.setValue(cc.profilePath).onChange(async (v) => {
                cc.profilePath = v.trim();
                await save();
            }),
        )
        .addButton((b) =>
            b.setButtonText(tr("新建模板", "New template")).onClick(async () => {
                const made = await co.note.createProfile();
                new Notice(
                    made
                        ? tr(`已新建 ${cc.profilePath}`, `Created ${cc.profilePath}`)
                        : tr(`${cc.profilePath} 已经有了`, `${cc.profilePath} already exists`),
                );
                await plugin.app.workspace.openLinkText(cc.profilePath, "", false);
            }),
        );
    text(
        tr("回复用的语言", "Reply language"),
        tr(
            "模型写的回复用这种语言；机器人的固定提示语跟着 Obsidian 的界面语言走",
            "The language the model writes replies in. The bot's fixed messages follow Obsidian's language",
        ),
        "lang",
        tr("中文", "English"),
    );
    text(
        tr("机器人的小表情", "The bot's mascot"),
        tr(
            "出现在它的一些固定回复里，比如 🐸；可以空着",
            "Shown in some of its fixed replies, e.g. 🐸. Can be empty",
        ),
        "mascot",
    );
    text(
        tr("进入对话模式的说法", "Phrases that start chat mode"),
        tr(
            "逗号隔开，可以加你自己的符号（比如 ？？）。整句就是其中一个：一直聊到你说「退出」；以它开头、后面还有话：接着回这句话，算自动进入的对话。/chat 和回复它的消息总能进入。情绪话、打招呼不会自动进入",
            "Separated by commas; symbols of your own (such as ??) work too. A message that is just one of them starts chat mode until you send /record. A message that starts with one gets an answer and starts an automatic chat. /chat and replying to the bot always start it. Moods and greetings do not",
        ),
        "chatWords",
    );
    num(
        tr(
            "自动进入的对话，多少分钟没说话回到记录模式",
            "Minutes of silence before an automatically started chat goes back to record mode",
        ),
        "",
        "chatIdleMin",
    );

    // ---- 人设
    new Setting(containerEl).setName(tr("人设", "Persona")).setHeading();
    toggle(
        tr("让它扮演一个角色", "Play a character"),
        tr(
            "默认它是一个爱你、关心你、带着母亲般温柔的角色。打开以后按下面那篇笔记写的角色回你：角色扮演、语 C、换一种语气都可以，语气、格式、长短全由笔记说了算。不重复说同一件事、不拿日记里别人的话套你、你明确说想伤害自己时放下角色认真回应，这几条不会变",
            "By default it is a warm, caring character who is on your side. Turn this on to have it answer as the character in the note below: role-play or just a different tone, with tone, format and length all set by the note. A few things never change: it doesn't repeat itself, doesn't apply other people's words in your notes to you, and drops the character to respond seriously if you say you want to hurt yourself",
        ),
        "personaOn",
    );
    new Setting(containerEl)
        .setName(tr("人设笔记", "Persona note"))
        .setDesc(
            tr(
                "一篇笔记，或者一个文件夹（里面每篇笔记是一个角色，在 Telegram 里发「人设」切换）",
                "A note, or a folder with one note per character (switch with /persona in Telegram)",
            ),
        )
        .addText((t) =>
            t.setValue(cc.personaPath).onChange(async (v) => {
                cc.personaPath = v.trim();
                await save();
            }),
        )
        .addButton((b) =>
            b.setButtonText(tr("新建模板", "New template")).onClick(async () => {
                const made = await co.persona.createPersona();
                new Notice(
                    made
                        ? tr(
                              `已新建 ${made}，打开它写上角色`,
                              `Created ${made}. Open it and describe the character`,
                          )
                        : tr("这篇人设笔记已经有了", "That persona note already exists"),
                );
                const open = made ?? co.persona.personaFiles()[0]?.path;
                if (open) await plugin.app.workspace.openLinkText(open, "", false);
            }),
        );

    // ---- 口癖
    new Setting(containerEl).setName(tr("口癖", "Catchphrases")).setHeading();
    toggle(
        tr("口癖马上回", "Answer catchphrases instantly"),
        tr(
            "你自己打招呼、撒欢的说法。发来的整句话就是下面某个触发词时，不等模型、马上回一句，这句话也不记进日记",
            "Your own greetings and happy noises. When a whole message is one of the trigger words below, it answers right away without the model, and the message is not saved",
        ),
        "quipsOn",
    );
    cc.quips.forEach((q, i) => {
        // 一条口癖的控件多，排成几行：触发词 + 回法 / 回什么 / 两个开关 + 删除
        const row = new Setting(containerEl)
            .setName(tr(`口癖 ${i + 1}`, `Catchphrase ${i + 1}`))
            .setClass("tg-companion-quip")
            .addText((t) =>
                t
                    .setPlaceholder(tr("触发词，逗号隔开", "Trigger words, separated by commas"))
                    .setValue(q.words)
                    .onChange(async (v) => {
                        q.words = v;
                        await save();
                    }),
            )
            .addDropdown((d) => {
                for (const k of Object.keys(QUIP_KINDS) as Quip["kind"][])
                    d.addOption(k, QUIP_KINDS[k]);
                d.setValue(q.kind).onChange(async (v) => {
                    q.kind = v as Quip["kind"];
                    await save();
                    redraw();
                });
            });
        if (q.kind === "reply") {
            row.addTextArea((t) => {
                t.setPlaceholder(tr("回什么，一行一句", "Replies, one per line"))
                    .setValue(q.replies)
                    .onChange(async (v) => {
                        q.replies = v;
                        await save();
                    });
                t.inputEl.rows = 3;
            });
        }
        row.controlEl.createDiv({ cls: "tg-companion-quip-break" });
        row.addToggle((t) =>
            t
                .setTooltip(
                    tr(
                        "回完这句，接下来说的话它都会接",
                        "After this reply it answers whatever you say next",
                    ),
                )
                .setValue(q.chat)
                .onChange(async (v) => {
                    q.chat = v;
                    await save();
                }),
        );
        row.controlEl.createSpan({
            cls: "tg-companion-quip-label",
            text: tr("回完进入对话模式", "Then chat"),
        });
        row.addToggle((t) =>
            t
                .setTooltip(
                    tr(
                        "说这个词代表心情好：对话里它会跟着你高兴，也会学着用这个词回你",
                        "This word means you're in a good mood: in chat it is happy with you and may use the word back",
                    ),
                )
                .setValue(q.happy)
                .onChange(async (v) => {
                    q.happy = v;
                    await save();
                }),
        );
        row.controlEl.createSpan({ cls: "tg-companion-quip-label", text: tr("开心", "Happy") });
        row.addExtraButton((b) =>
            b
                .setIcon("trash")
                .setTooltip(tr("删掉这条", "Delete"))
                .onClick(async () => {
                    cc.quips.splice(i, 1);
                    await save();
                    redraw();
                }),
        );
    });
    new Setting(containerEl)
        .setDesc(
            tr(
                "触发词用逗号隔开。「开心」表示你说这个词的时候心情好，对话里它会跟着你高兴",
                "Separate trigger words with commas. “Happy” means you're in a good mood when you say the word; in chat it is happy with you",
            ),
        )
        .addButton((b) =>
            b.setButtonText(tr("添加口癖", "Add a catchphrase")).onClick(async () => {
                cc.quips.push({ words: "", kind: "echo", replies: "", chat: false, happy: true });
                await save();
                redraw();
            }),
        );
}
