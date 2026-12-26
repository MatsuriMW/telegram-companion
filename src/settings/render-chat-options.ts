import type { CompanionControls } from "./companion-controls";
import { tr } from "../localization/select-interface-language";
import { Notice, Setting } from "obsidian";

export function renderChatOptions({
    containerEl,
    plugin,
    co,
    cc,
    save,
    toggle,
    text,
    num,
}: CompanionControls) {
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
}
