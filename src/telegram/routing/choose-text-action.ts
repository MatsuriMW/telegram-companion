import { privateCommand } from "../../commands/private-command";
import { matchQuip } from "../../chat/match-quick-reply";
import { chatCommand, chatTrigger } from "../../chat/recognize-chat-intent";
import { matchCustom } from "../../commands/match-custom-command";
import type { CompanionSettings } from "../../settings/companion-settings";
import type { Builtin } from "../../commands/builtin-actions";
import type { CustomCommand } from "../../commands/custom-command";

// 作息口令：比较前去掉句尾的标点和语气（「去吃饭了！」「睡了～」）
const SLEEP_RE =
    /^(?:我?(?:去|要|准备|该)?睡(?:觉)?(?:了|去了|啦|咯)|睡觉|晚安|休息了|不干了|收工了?|困了睡了)$/;
const WAKE_RE = /^(?:我?起(?:床)?(?:了|啦)|起床|醒了|醒啦|早安|早)$/;
const MEAL_RE =
    /^我?(?:去|要去|准备|先去)?(?:吃(?:个|点)?(?:早|午|晚)?(?:饭|餐)|吃夜宵|开饭)(?:了|去了|啦|咯|去)?$/;
const WORKOUT_RE = /^我?(?:去|要去|先去)?(?:锻炼|健身|运动|跑步|打球|打篮球)(?:了|去了|啦|咯|去)?$/;
const NAP_RE = /^我?(?:去|先去)?(?:午睡|睡午觉|小睡|眯一?会儿?)(?:了|去了|啦|一下)?$/;
const BACK_RE =
    /^(?:我?回来了|吃完(?:饭)?了?|吃饱了|吃完啦|练完了|锻炼完了|跑完了|打完球了|运动完了|睡醒了|午睡醒了)$/;

interface TextOptions {
    text: string;
    commands: CustomCommand[];
    aliases: readonly Pick<Builtin, "key" | "says">[];
    cfg: Pick<CompanionSettings, "quipsOn" | "quips" | "chatWords"> | null;
    inChat: "explicit" | "auto" | false;
    replyingToBot: boolean;
    reminders: {
        pushWorkout: boolean;
        pushStale: boolean;
        pushCards: boolean;
        pushInsight: boolean;
    };
    schedule: {
        capacityText: boolean;
        tgBreakStart: boolean;
        tgBreakEnd: boolean;
        markDay: boolean;
        breakWord?: string;
    };
}
export function chooseTextAction({
    text,
    commands,
    aliases,
    cfg,
    inChat,
    replyingToBot,
    reminders: nn,
    schedule: naut,
}: TextOptions) {
    const request = privateCommand(text);
    if (request) return { kind: "private", request } as const;
    // 自定义命令：「当成内置指令」的，换成那条指令的说法往下照常走
    const custom = matchCustom(commands, text);
    const alias =
        custom?.cmd.kind === "alias" ? aliases.find((b) => b.key === custom.cmd.target) : undefined;
    const said = alias ? alias.says : text.trim();
    const said0 = said.replace(/[!！。.~～…\s]+$/, "");
    const cmd = said.replace(/[!！。.~～?？\s]+$/, "");
    const chatWord = cfg ? chatTrigger(cfg.chatWords, said) : null; // 用进入对话模式的说法说的
    const dayCmd = SLEEP_RE.test(said0) ? "sleep" : WAKE_RE.test(said0) ? "wake" : null;
    const breakStart = MEAL_RE.test(said0)
        ? "吃饭"
        : WORKOUT_RE.test(said0)
          ? "锻炼"
          : NAP_RE.test(said0)
            ? "午睡"
            : null;
    const breakEnd =
        BACK_RE.test(said0) ||
        (said0 === "醒了" && !!naut.breakWord && /睡|眯/.test(naut.breakWord));

    if (custom?.cmd.kind === "note" || custom?.cmd.kind === "ask")
        return { kind: custom.cmd.kind, custom } as const;
    if (/^(?:帮助|怎么用|指令|\/help)$/.test(cmd)) return { kind: "help" } as const;
    if (cfg) {
        const chatCmd = chatCommand(said);
        if (chatCmd === "voice") return { kind: "companion", command: "voice" } as const;
        if (chatCmd === "enter" || chatWord === "whole")
            return { kind: "companion", command: "enter" } as const;
        if (chatCmd === "exit") return { kind: "companion", command: "exit" } as const;
        if (/^(?:模式|现在什么模式|\/mode)$/.test(cmd))
            return { kind: "companion", command: "mode" } as const;
        if (/^(?:人设|角色|换人设|切换人设|\/persona)$/.test(cmd))
            return { kind: "companion", command: "persona" } as const;
        if (/^(?:模型|换模型|切换模型|\/model)$/.test(cmd))
            return { kind: "companion", command: "model" } as const;
        if (/^(?:更新画像|更新档案|更新一下你对我的了解|\/profile)$/.test(cmd))
            return { kind: "companion", command: "refresh" } as const;
        if (/^(?:你了解我什么|你眼里的我|画像|我的画像|\/me)$/.test(cmd))
            return { kind: "companion", command: "profile" } as const;
    }
    if (nn.pushWorkout && /^(?:今天练什么|练什么|健身|\/train)$/.test(cmd))
        return { kind: "reminder", command: "workout" } as const;
    if (nn.pushStale && /^(?:拖延|拖了什么|\/stale)$/.test(cmd))
        return { kind: "reminder", command: "stale" } as const;
    if (nn.pushCards && /^(?:闪卡|卡片|复习|\/cards)$/.test(cmd))
        return { kind: "reminder", command: "cards" } as const;
    if (nn.pushInsight && /^(?:周洞察|这周做了什么|本周|\/week)$/.test(cmd))
        return { kind: "reminder", command: "insight" } as const;

    if (naut.capacityText && /^(?:[?？]|\/now)$/.test(said))
        return { kind: "schedule", command: "capacity" } as const;
    if (naut.tgBreakStart && breakStart)
        return { kind: "schedule", command: "pause", breakStart } as const;
    if (naut.tgBreakEnd && breakEnd && naut.breakWord !== undefined)
        return { kind: "schedule", command: "resume" } as const;
    if (naut.markDay && dayCmd) return { kind: "schedule", command: "mark", dayCmd, said } as const;
    if (cfg) {
        if (dayCmd === "sleep") return { kind: "sleep", said } as const;
        if (/^(?:小结|今天做了什么|\/summary)$/.test(cmd)) return { kind: "summary" } as const;
        // ---- 两种模式
        // 这些在任何模式下都当记录：「记 」开头、任务口令、带链接的；
        // 自动进入的对话里太长的（多半是贴过来的摘录），用进入对话的说法开头的除外
        const noted = /^记[:：\s]/.test(said);
        const taskOrLink =
            /^(?:done|doing|todo|later|now)\b/i.test(said) || /https?:\/\//.test(said);
        const implicitFromAutoChat =
            !noted && !taskOrLink && inChat === "auto" && said.length > 100 && chatWord !== "lead";
        const recordish =
            noted ||
            taskOrLink ||
            (inChat !== "explicit" && said.length > 100 && chatWord !== "lead");

        if (recordish) {
            return implicitFromAutoChat
                ? ({ kind: "capture", noted, implicitFromAutoChat: true } as const)
                : ({ kind: "capture", noted } as const);
        }
        if (inChat) return { kind: "chat", said, enter: false } as const;
        const hit = cfg.quipsOn && matchQuip(cfg, said);
        if (hit) return { kind: "quick", hit } as const;
        if (chatWord === "lead" || replyingToBot)
            return { kind: "chat", said, enter: true } as const;
    }
    return { kind: "capture", noted: false } as const;
}
export type TextAction = ReturnType<typeof chooseTextAction>;
