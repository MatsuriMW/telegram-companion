import type { TFile, Vault } from "obsidian";

import { bodyOffset } from "./journal/markdown-frontmatter";

export function appendMessage(existingContent: string, message: string): string {
    const trimmed = existingContent.trim();

    if (trimmed === "") {
        return message;
    }

    if (existingContent.endsWith("\n")) {
        return `${existingContent}${message}`;
    }

    return `${existingContent}\n${message}`;
}

export async function insertMessage(vault: Vault, message: string, tFile: TFile): Promise<void> {
    await vault.process(tFile, (data) => appendMessage(data, message));
}

export async function insertMessageAtTop(
    vault: Vault,
    message: string,
    tFile: TFile,
): Promise<void> {
    await vault.process(tFile, (data) => {
        const offset = bodyOffset(data);
        if (offset === null) throw new Error("Unclosed YAML frontmatter");
        const head = data.slice(0, offset);
        const eol = data.includes("\r\n") ? "\r\n" : "\n";
        const separator = head.trimEnd().endsWith("---") && !head.endsWith("\n") ? eol : "";
        return head + separator + message + eol + data.slice(offset);
    });
}

function getHeadingLevel(line: string): number {
    const match = line.trim().match(/^(#+)/);
    return match ? match[1].length : 0;
}

export async function insertMessageAfterHeading(
    vault: Vault,
    message: string,
    tFile: TFile,
    heading: string,
    reverse = false,
): Promise<void> {
    await vault.process(tFile, (data) => {
        const lines = data.split("\n");
        const headingIndex = lines.findIndex((line) => line.trim() === heading.trim());

        if (headingIndex !== -1) {
            if (reverse) {
                lines.splice(headingIndex + 1, 0, message);
            } else {
                const targetLevel = getHeadingLevel(lines[headingIndex]);
                let sectionEnd = lines.length;

                for (let i = headingIndex + 1; i < lines.length; i++) {
                    const lineLevel = getHeadingLevel(lines[i]);
                    if (lineLevel > 0 && lineLevel <= targetLevel) {
                        sectionEnd = i;
                        break;
                    }
                }

                let insertIndex = headingIndex + 1;
                for (let i = sectionEnd - 1; i > headingIndex; i--) {
                    if (lines[i].trim() !== "") {
                        insertIndex = i + 1;
                        break;
                    }
                }

                lines.splice(insertIndex, 0, message);
            }
            return lines.join("\n");
        }

        // If heading doesn't exist, create it at the end
        let newData = data;
        if (data.length > 0) {
            if (!data.endsWith("\n")) {
                newData += "\n\n";
            } else if (!data.endsWith("\n\n")) {
                newData += "\n";
            }
        }

        return `${newData}${heading}\n${message}`;
    });
}
