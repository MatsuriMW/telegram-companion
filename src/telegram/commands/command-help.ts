import { privateMenu, available, type CommandContext, describe } from "./command-menu";
import { esc } from "../delivery/format-telegram-html";
import { tr, isZh } from "../../localization/select-interface-language";
import { splitTriggers, triggerWords } from "../../commands/trigger-words";

export function helpHtml(plugin: CommandContext): string {
    const tools = privateMenu(plugin).map((c) => "/" + c.command + " " + c.description);
    return (
        (isZh() ? helpZh(plugin) : helpEn(plugin)) +
        customHelp(plugin) +
        (tools.length
            ? "\n\n" + tr("仅限已绑定私聊", "Bound private chat only") + "\n" + tools.join("\n")
            : "")
    );
}

// 进入对话模式的说法，指令表里列前三个
function chatWords(plugin: CommandContext): string {
    return splitTriggers(plugin.companion.cfg.chatWords)
        .slice(0, 3)
        .map((w) => `<code>${esc(w)}</code>`)
        .join(" ");
}

// 用户自己设的命令，列在指令表最后：每条一行，第一个触发词 + 它做什么
function customHelp(plugin: CommandContext): string {
    const lines = (plugin.settings.custom_commands || []).flatMap((c) => {
        const first = triggerWords(c.words)[0];
        return first ? [`<code>${esc(first)}</code> ${esc(describe(c))}`] : [];
    });
    return lines.length
        ? `\n\n🧩 <b>${tr("你自己设的命令", "Your own commands")}</b>\n${lines.join("\n")}`
        : "";
}

// English help: slash commands only. The Chinese phrases (睡了, 对话模式 …) still work but are not listed.
function helpEn(plugin: CommandContext): string {
    const a = available(plugin);
    const m = plugin.companion.m;
    if (!a.companion) {
        return `📮 <b>What I can do</b>\n\nMessages go to your usual note. Model commands require the companion.\n/task text adds a to-do`;
    }
    const lines = [
        `${m} <b>What I can do</b>`,
        "",
        "🔀 <b>Two modes</b>",
        "📝 Record mode (default): everything you send is saved",
        "💬 Chat mode: I answer every message, and the chat is not saved",
        "· /chat starts it, /record goes back",
        "· /voice: chat mode where every reply is a voice message (needs a voice command in the settings)",
        `· Starting a message with ${chatWords(plugin)}, or replying to me, also starts it; after a while of silence I go back to recording`,
        "",
        "⌨️ <b>Commands</b>",
    ];
    if (a.spiral) lines.push("/now today's spiral schedule");
    lines.push("/summary what you did today", "/mode which mode is on");
    if (a.notify) {
        lines.push(
            "/train today's workout",
            "/stale things put off for days (with buttons)",
            "/cards flashcards due today",
            "/week what you did this week",
        );
    }
    lines.push(
        "/me what I know about you",
        "/profile update it now (otherwise every Sunday, and after longer chats)",
        "/model see which model is used, switch with buttons",
        "/persona have me play a character, or switch",
        "/task text adds a to-do",
    );
    return lines.join("\n");
}

function helpZh(plugin: CommandContext): string {
    const a = available(plugin);
    const m = plugin.companion.m;
    if (!a.companion) {
        return `📮 <b>我能做的事</b>\n\n普通消息记到平时保存消息的笔记。问模型命令需要开启陪伴。\n/task 内容 记一条待办`;
    }
    const lines = [
        `${m} <b>我能做的事</b>`,
        "",
        "🔀 <b>两种模式</b>",
        "📝 记录模式（默认）：发什么记什么",
        "💬 对话模式：每句都回你，对话不进日记",
        `· ${chatWords(plugin)} /chat 进入，<code>退出</code> /record 回来`,
        "· 用这些说法开头、后面接着说话，或者回复我的消息，也会进入；一阵子不说话自动回来",
        "· 对话里想记一句：<code>记 明天买牛奶</code>",
        "· <code>语音模式</code> /voice：对话模式，但每句都用语音回（要先在设置里填配音命令）",
        "",
        "⌨️ <b>指令</b>",
    ];
    if (a.spiral) lines.push("<code>?</code> /now 今天的螺旋日程");
    lines.push(
        "<code>小结</code> /summary 今天做了什么",
        "<code>睡了</code> <code>去睡了</code> <code>休息了</code> 收工 + 小结",
    );
    if (a.spiral) {
        lines.push(
            "<code>起了</code> 开始今天（顺便算昨晚睡了多久）",
            "<code>去吃饭了</code> → <code>吃完了</code> 暂停手上的事，吃完切回来",
            "<code>去锻炼了</code> → <code>练完了</code>　<code>午睡</code> → <code>醒了</code>",
        );
    }
    lines.push("<code>模式</code> /mode 现在是哪种模式");
    if (a.notify) {
        lines.push(
            "<code>今天练什么</code> /train 健身安排",
            "<code>拖延</code> /stale 拖了好几天的事（带按钮）",
            "<code>闪卡</code> /cards 今天到期几张",
            "<code>周洞察</code> /week 这周做了什么",
        );
    }
    lines.push(
        "<code>你了解我什么</code> /me 我现在对你的了解",
        "<code>更新画像</code> /profile 现在就更新（平时每周日自动，聊得多的时候聊完也会记）",
        "<code>模型</code> /model 看现在用哪个模型、点按钮切换",
        "<code>人设</code> /persona 让我扮演一个角色、换角色",
        "/task 内容 记一条待办",
    );
    const quips = (plugin.companion.cfg.quips || [])
        .map((q) => splitTriggers(q.words)[0])
        .filter(Boolean);
    if (plugin.companion.cfg.quipsOn && quips.length) {
        lines.push(
            "",
            `🫶 ${quips
                .slice(0, 4)
                .map((w) => `<code>${esc(w)}</code>`)
                .join(" ")} 随时都可以`,
        );
    }
    return lines.join("\n");
}
