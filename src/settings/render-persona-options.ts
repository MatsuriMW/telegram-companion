import type { CompanionControls } from "./companion-controls";
import { tr } from "../localization/select-interface-language";
import { normalizePath, Notice, Setting } from "obsidian";

function pathHint(plugin: CompanionControls["plugin"], raw: string): string {
    const trimmed = raw.trim();
    if (!trimmed) return "";
    const exists = Boolean(plugin.app.vault.getAbstractFileByPath(normalizePath(trimmed)));
    return exists ? tr(" · ✅ 存在", " · ✅ Found") : tr(" · ⚠️ 未找到", " · ⚠️ Not found");
}

export function renderPersonaOptions({
    containerEl,
    plugin,
    co,
    cc,
    save,
    toggle,
}: CompanionControls) {
    toggle(
        tr("让它扮演一个角色", "Play a character"),
        tr(
            "默认它是一个爱你、关心你、带着母亲般温柔的角色。打开以后按下面那篇笔记写的角色回你：角色扮演、语 C、换一种语气都可以，语气、格式、长短全由笔记说了算。不重复说同一件事、不拿日记里别人的话套你、你明确说想伤害自己时放下角色认真回应，这几条不会变",
            "By default it is a warm, caring character who is on your side. Turn this on to have it answer as the character in the note below: role-play or just a different tone, with tone, format and length all set by the note. A few things never change: it doesn't repeat itself, doesn't apply other people's words in your notes to you, and drops the character to respond seriously if you say you want to hurt yourself",
        ),
        "personaOn",
    );
    const baseDesc = () =>
        tr(
            "一篇笔记，或者一个文件夹（里面每篇笔记是一个角色，在 Telegram 里发「人设」切换）",
            "A note, or a folder with one note per character (switch with /persona in Telegram)",
        );
    const personaRow = new Setting(containerEl)
        .setName(tr("人设笔记", "Persona note"))
        .setDesc(baseDesc() + pathHint(plugin, cc.personaPath));
    personaRow
        .addText((t) =>
            t.setValue(cc.personaPath).onChange(async (v) => {
                cc.personaPath = v.trim();
                personaRow.setDesc(baseDesc() + pathHint(plugin, cc.personaPath));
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
}
