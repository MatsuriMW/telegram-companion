import type { CompanionControls } from "./companion-controls";
import type { Quip } from "./companion-settings";
import { tr } from "../localization/select-interface-language";
import { Setting } from "obsidian";

const QUIP_KINDS: Record<Quip["kind"], string> = {
    hello: tr("打招呼（带上今天在做什么）", "Greeting (mentions what you're doing today)"),
    echo: tr("跟着说（你说几声，它多说一声）", "Echo (says it back once more than you did)"),
    reply: tr("回我写的话（随机一句）", "A random line from my list"),
};

export function renderCatchphraseEditor({
    containerEl,
    redraw,
    cc,
    save,
    toggle,
}: CompanionControls) {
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
            .setClass("tg-companion-rule-editor")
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
        row.controlEl.createDiv({ cls: "tg-companion-rule-editor-break" });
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
            cls: "tg-companion-rule-editor-label",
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
        row.controlEl.createSpan({
            cls: "tg-companion-rule-editor-label",
            text: tr("开心", "Happy"),
        });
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
