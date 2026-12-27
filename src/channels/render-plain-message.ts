import type { RichBlock } from "./channel-contract";

export function stripLightMarkdown(text: string): string {
    return text
        .replace(/`([^`\n]+)`/g, "$1")
        .replace(/\*\*([^*\n]+?)\*\*/g, "$1")
        .replace(/(^|[\s(（])\*([^*\n]+?)\*(?=[\s.,!?;:)。，！？；：)）]|$)/g, "$1$2");
}

export function renderPlainMessage(blocks: readonly RichBlock[]): string {
    const parts: string[] = [];
    for (const block of blocks) {
        switch (block.kind) {
            case "heading":
                parts.push(block.icon ? `${block.icon} ${block.text}` : block.text);
                break;
            case "paragraph":
            case "footnote":
                parts.push(stripLightMarkdown(block.text));
                break;
            case "list": {
                const lines = block.items.map((item) => stripLightMarkdown(item));
                parts.push(block.title ? `${block.title}\n${lines.join("\n")}` : lines.join("\n"));
                break;
            }
            case "divider":
                parts.push("---------------");
                break;
        }
    }
    return parts.filter(Boolean).join("\n\n");
}
