import type TelegramCompanionPlugin from "../../plugin/telegram-companion-plugin";
import type { CustomCommand } from "../../commands/custom-command";
import { builtins } from "../../commands/builtin-actions";
import { detectInstalledIntegrations } from "../../integrations/plugin-availability";
import { commandRecipes, recipeConflict } from "../../commands/command-recipes";
import { isZh, tr } from "../../localization/select-interface-language";
import { type ButtonComponent, Notice, Setting } from "obsidian";

const commandKinds = (): Record<CustomCommand["kind"], string> => ({
    alias: tr("当成内置指令", "Same as a built-in command"),
    note: tr("记到笔记", "Save to a note"),
    ask: tr("问模型", "Ask the model"),
});

function renderRecipes(el: HTMLElement, plugin: TelegramCompanionPlugin, redraw: () => void) {
    const recipes = commandRecipes(isZh());
    const settings = plugin.settings;
    const row = new Setting(el)
        .setName(tr("命令模板", "Command templates"))
        .setClass("tg-companion-rule-editor");
    let selected: CustomCommand | undefined;
    let add: ButtonComponent;
    const preview = () => {
        const conflict = selected && recipeConflict(settings, selected);
        add.setDisabled(!selected || !!conflict);
        if (!selected) {
            row.setDesc(
                tr(
                    "先预览，再添加。添加后可以像普通命令一样编辑或删除。",
                    "Preview a template before adding it. Edit or remove it like any other command.",
                ),
            );
            return;
        }
        const destination =
            selected.kind === "note"
                ? tr("沿用平时的保存位置", "Uses your usual note")
                : tr(
                      "需要开启陪伴，提问和回答不记入日记",
                      "Requires the companion. No journal entry.",
                  );
        const source =
            conflict === "command"
                ? tr("自定义命令", "a custom command")
                : conflict === "chat"
                  ? tr("对话触发词", "a chat trigger")
                  : tr("口癖", "a catchphrase");
        const warning = conflict
            ? tr(
                  `「${selected.words}」已用于${source}，请换个模板或手动添加其他触发词。`,
                  `“${selected.words}” is already used by ${source}. Pick another template or add a different trigger manually.`,
              )
            : "";
        row.setDesc(
            (warning ? warning + " " : "") +
                commandKinds()[selected.kind] +
                " · " +
                destination +
                " · " +
                (selected.format || selected.prompt),
        );
        return !conflict;
    };
    row.addDropdown((d) => {
        d.addOption("", tr("选择模板", "Choose a template"));
        d.selectEl.addEventListener("focus", preview);
        for (const recipe of recipes) d.addOption(recipe.words, recipe.words);
        d.onChange((value) => {
            selected = recipes.find((c) => c.words === value);
            preview();
        });
    }).addButton((b) => {
        add = b;
        b.setButtonText(tr("添加模板", "Add template")).onClick(async () => {
            if (!selected || !preview()) return;
            const command = { ...selected };
            settings.custom_commands.push(command);
            preview();
            try {
                await plugin.applySettings(undefined, { syncMenu: true });
            } catch {
                settings.custom_commands = settings.custom_commands.filter((c) => c !== command);
                new Notice(tr("模板保存失败，请重试。", "Could not save the template. Try again."));
            }
            redraw();
        });
    });
    preview();
    return preview;
}

/** 设置页「自定义命令」一节。redraw 用来在增删命令、换做法后重画。 */
export function renderCustomCommands(
    containerEl: HTMLElement,
    plugin: TelegramCompanionPlugin,
    redraw: () => void,
): void {
    const s = plugin.settings;
    const save = () => plugin.applySettings(undefined, { syncMenu: true });
    const a = {
        companion: plugin.companion.on(),
        ...detectInstalledIntegrations(plugin.app, !!plugin.settings.contextBridge.agentDeck),
    };
    const preview = renderRecipes(containerEl, plugin, redraw);

    (s.custom_commands || []).forEach((c, i) => {
        const row = new Setting(containerEl)
            .setName(tr(`命令 ${i + 1}`, `Command ${i + 1}`))
            .setClass("tg-companion-rule-editor")
            .addText((t) =>
                t
                    .setPlaceholder(tr("触发词，逗号隔开", "Trigger words, separated by commas"))
                    .setValue(c.words)
                    .onChange(async (v) => {
                        c.words = v;
                        preview();
                        await save();
                    }),
            )
            .addDropdown((d) => {
                const kinds = commandKinds();
                for (const k of Object.keys(kinds) as CustomCommand["kind"][])
                    d.addOption(k, kinds[k]);
                d.setValue(c.kind).onChange(async (v) => {
                    c.kind = v as CustomCommand["kind"];
                    await save();
                    redraw();
                });
            });
        if (c.kind === "alias") {
            // 只列这台设备上能用的；已经选了的照样留着
            const opts = builtins().filter((b) => !b.needs || a[b.needs] || b.key === c.target);
            if (!opts.some((b) => b.key === c.target)) {
                c.target = opts[0].key;
                void plugin.applySettings(undefined, { syncMenu: true });
            }
            row.addDropdown((d) => {
                for (const b of opts) d.addOption(b.key, b.label);
                d.setValue(c.target).onChange(async (v) => {
                    c.target = v;
                    await save();
                });
            });
        } else if (c.kind === "note") {
            row.addText((t) =>
                t
                    .setPlaceholder(
                        tr(
                            "笔记路径，留空沿用平时的保存位置",
                            "Leave blank to use your usual note",
                        ),
                    )
                    .setValue(c.path)
                    .onChange(async (v) => {
                        c.path = v;
                        await save();
                    }),
            ).addText((t) =>
                t
                    .setPlaceholder("- {{text}}")
                    .setValue(c.format)
                    .onChange(async (v) => {
                        c.format = v;
                        await save();
                    }),
            );
        } else {
            row.addTextArea((t) => {
                t.setPlaceholder(
                    tr(
                        "要它做什么，比如：根据我今天的日记，挑三件做成的事。{{text}} 是触发词后面的话",
                        "What to do, e.g. Pick three things I got done today from my notes. {{text}} is what follows the trigger",
                    ),
                )
                    .setValue(c.prompt)
                    .onChange(async (v) => {
                        c.prompt = v;
                        await save();
                    });
                t.inputEl.rows = 3;
            });
        }
        row.addExtraButton((b) =>
            b
                .setIcon("trash")
                .setTooltip(tr("删掉这条", "Delete"))
                .onClick(async () => {
                    s.custom_commands.splice(i, 1);
                    await save();
                    redraw();
                }),
        );
    });
    new Setting(containerEl)
        .setDesc(
            tr(
                "触发词可以是字、词或符号（? ! zz 灵感），逗号隔开；「/」开头、只用英文小写字母数字下划线的（/idea）还会出现在 Telegram 的「/」菜单里。当成内置指令：整句就是触发词时，等于发了那条指令。记到笔记：「灵感 内容」把内容按格式记进那篇笔记，路径空着就记到平时记消息的地方；格式里 {{text}} 是内容、{{time}} 是时刻、{{date}} 是日期，写成 - [ ] {{text}} 就是一条待办。问模型：带着陪伴档案和近一周的日记，按你写的提示词回，用的是「背后的模型」里选的那个。自定义命令比内置的说法先认",
                "A trigger can be a word or a symbol (? ! zz idea), separated by commas. One that starts with “/” and uses only lowercase letters, digits and underscores (/idea) also shows up in Telegram's “/” menu. Same as a built-in command: a message that is just the trigger does what that command does. Save to a note: “idea text” saves the text to that note in the format you give; with no path it goes where messages are normally saved. In the format, {{text}} is the text, {{time}} the time and {{date}} the date; “- [ ] {{text}}” makes a to-do. Ask the model: answers your prompt with your profile note and the last week of daily notes at hand, using the model chosen under Model. Custom commands are checked before the built-in phrases",
            ),
        )
        .addButton((b) =>
            b.setButtonText(tr("添加命令", "Add a command")).onClick(async () => {
                s.custom_commands = [
                    ...(s.custom_commands || []),
                    {
                        words: "",
                        kind: "note",
                        target: "help",
                        path: "",
                        format: "- {{text}}",
                        prompt: "",
                    },
                ];
                await save();
                redraw();
            }),
        );
}
