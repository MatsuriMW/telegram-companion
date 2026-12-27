import type { ActionButton, OutboundMessage } from "./channel-contract";
import { stripLightMarkdown } from "./render-plain-message";

export interface FeishuCardElement {
    tag: "markdown" | "hr" | "action" | "note";
    content?: string;
    elements?: Array<{ tag: "plain_text"; content: string }>;
    actions?: Array<{
        tag: "button";
        type: "default" | "primary" | "danger";
        text: { tag: "plain_text"; content: string };
        value: { actionId: string };
    }>;
}

export interface FeishuCardPayload {
    config: { wide_screen_mode: true };
    header?: {
        template: "blue" | "grey";
        title: { tag: "plain_text"; content: string };
    };
    elements: FeishuCardElement[];
}

function toFeishuButton(button: ActionButton) {
    return {
        tag: "button" as const,
        type: button.style ?? ("default" as const),
        text: { tag: "plain_text" as const, content: button.label },
        value: { actionId: button.actionId },
    };
}

/**
 * Pure renderer producing Feishu Interactive Card 2.0 JSON from a platform-agnostic OutboundMessage.
 */
export function renderFeishuCard(msg: OutboundMessage): FeishuCardPayload {
    let header: FeishuCardPayload["header"];
    const elements: FeishuCardElement[] = [];

    for (let i = 0; i < msg.blocks.length; i++) {
        const block = msg.blocks[i];
        if (block.kind === "heading" && i === 0 && !header) {
            const titleText = block.icon ? `${block.icon} ${block.text}` : block.text;
            header = {
                template: "blue",
                title: { tag: "plain_text", content: titleText },
            };
            continue;
        }
        switch (block.kind) {
            case "heading": {
                const titleText = block.icon
                    ? `${block.icon} **${block.text}**`
                    : `**${block.text}**`;
                elements.push({ tag: "markdown", content: titleText });
                break;
            }
            case "paragraph":
                elements.push({ tag: "markdown", content: block.text });
                break;
            case "list": {
                const head = block.title ? `**${block.title}**\n` : "";
                elements.push({
                    tag: "markdown",
                    content: head + block.items.join("\n"),
                });
                break;
            }
            case "divider":
                elements.push({ tag: "hr" });
                break;
            case "footnote":
                elements.push({
                    tag: "note",
                    elements: [{ tag: "plain_text", content: stripLightMarkdown(block.text) }],
                });
                break;
        }
    }

    if (msg.actions?.length) {
        for (const row of msg.actions) {
            if (!row.length) continue;
            elements.push({
                tag: "action",
                actions: row.map(toFeishuButton),
            });
        }
    }

    return {
        config: { wide_screen_mode: true },
        ...(header ? { header } : {}),
        elements,
    };
}
