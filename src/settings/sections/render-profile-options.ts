import type { CompanionControls } from "../companion-controls";
import { tr } from "../../localization/select-interface-language";
import { normalizePath, Setting, Notice } from "obsidian";

function extraNotesHint(plugin: CompanionControls["plugin"], raw: string): string {
    const lines = raw
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);
    if (!lines.length) return "";
    const missing = lines.filter(
        (line) => !plugin.app.vault.getAbstractFileByPath(normalizePath(line)),
    );
    if (!missing.length) {
        return tr(` · ✅ ${lines.length} 个路径均存在`, ` · ✅ ${lines.length} path(s) found`);
    }
    return tr(
        ` · ⚠️ 未找到 ${missing.length}/${lines.length} 个路径`,
        ` · ⚠️ ${missing.length}/${lines.length} path(s) not found`,
    );
}

export function renderProfileOptions({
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
    const refreshInfo = new Setting(containerEl)
        .setName(tr("最近一次完整更新", "Last full refresh"))
        .setDesc(co.profile.profileStatus());
    const resultId = co.profile.resendableId();
    if (resultId)
        refreshInfo.addButton((b) =>
            b.setButtonText(tr("核对后补发本次结果", "Resend this result")).onClick(async () => {
                b.setDisabled(true);
                const result = await co.profile.resendProfile(resultId);
                new Notice(result.msg ?? co.profile.profileStatus());
                redraw();
            }),
        );
    toggle(
        tr("每周日重写「近况」", "Rewrite “Recently” every Sunday"),
        tr(
            "读这一周的日记、下面额外参考的笔记，整段重写档案末尾的「🔄 近况」；发现长期的新特点时发到 Telegram，点 ✅ 才写进你手写的那几节",
            "Reads the week's daily notes and the extra notes below and rewrites the “🔄 Recently” section at the end of the profile. Lasting new traits are sent to Telegram and only added to the sections you wrote if you tap ✅",
        ),
        "weeklyUpdate",
    );
    text(tr("　时间（每周日）", "　Time (Sundays)"), "", "weeklyUpdateAt", "22:30");
    toggle(
        tr("参考对话模式里你说过的话", "Use what you said in chat mode"),
        tr(
            "对话内容只存在本插件的数据里，不进日记和笔记，每周更新完就清空。关掉以后下面的「聊完就整理」也不做",
            "Chats are only kept in this plugin's data, never in your notes, and are cleared after each weekly update. When off, “Update after each chat” below is skipped too",
        ),
        "useChat",
    );
    toggle(
        tr("聊完就整理", "Update after each chat"),
        tr(
            "对话结束（退出、超时、收工）时，这段对话里你说的话够多，就把新信息并进「近况」，并告诉你记了什么；不够多就先攒着",
            "When a chat ends (you leave, it times out, or you end the day) and you said enough, new facts are merged into “Recently” and it tells you what it noted; otherwise it waits for more",
        ),
        "incUpdate",
    );
    num(
        tr("　攒够多少个字才整理", "　Characters needed before updating"),
        tr(
            "只算你说的话；之前没攒够的会一起算",
            "Only counts what you said; earlier leftovers count too",
        ),
        "incMinChars",
    );
    const extraBase = () =>
        tr(
            "一行一个路径，可以是笔记（取开头一段）或文件夹（取文件名排最后的那一篇），比如周报、项目复盘",
            "One path per line: a note (its opening part is used) or a folder (the note whose name sorts last), e.g. weekly reviews or project retros",
        );
    const extraRow = new Setting(containerEl)
        .setName(tr("每周更新时额外参考的笔记", "Extra notes for the weekly update"))
        .setDesc(extraBase() + extraNotesHint(plugin, cc.extraNotes));
    extraRow.addTextArea((t) => {
        t.setValue(cc.extraNotes).onChange(async (v) => {
            cc.extraNotes = v;
            extraRow.setDesc(extraBase() + extraNotesHint(plugin, cc.extraNotes));
            await save();
        });
        t.inputEl.rows = 3;
    });
}
