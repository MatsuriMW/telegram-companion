import type {
    ActionButton,
    OutboundAttachment,
    OutboundMessage,
    OutboundOptions,
    RichBlock,
} from "./channel-contract";

export function heading(text: string, icon?: string): RichBlock {
    return icon ? { kind: "heading", text, icon } : { kind: "heading", text };
}

export function paragraph(text: string): RichBlock {
    return { kind: "paragraph", text };
}

export function bulletList(items: string[], title?: string): RichBlock {
    return title ? { kind: "list", title, items } : { kind: "list", items };
}

export function divider(): RichBlock {
    return { kind: "divider" };
}

export function footnote(text: string): RichBlock {
    return { kind: "footnote", text };
}

export function richMessage(
    blocks: RichBlock[],
    extras?: {
        actions?: ActionButton[][];
        attachments?: OutboundAttachment[];
        options?: OutboundOptions;
    },
): OutboundMessage {
    return {
        blocks,
        ...(extras?.actions?.length ? { actions: extras.actions } : {}),
        ...(extras?.attachments?.length ? { attachments: extras.attachments } : {}),
        ...(extras?.options ? { options: extras.options } : {}),
    };
}
