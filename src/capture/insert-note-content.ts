import type { Vault, TFile } from "obsidian";
import { proseIndices } from "../journal/markdown-lines";
import { editNoteBody } from "../journal/markdown-frontmatter";
export function appendMessage(existingContent: string, message: string): string {
    return editNoteBody(existingContent, (body) => {
        const trimmed = body.trim();

        if (trimmed === "") {
            return message;
        }

        if (body.endsWith("\n")) {
            return `${body}${message}`;
        }

        return `${body}\n${message}`;
    });
}

export async function insertMessage(vault: Vault, message: string, tFile: TFile): Promise<void> {
    await vault.process(tFile, (data) => appendMessage(data, message));
}

export async function insertMessageAtTop(
    vault: Vault,
    message: string,
    tFile: TFile,
): Promise<void> {
    await vault.process(tFile, (data) => editNoteBody(data, (body) => message + "\n" + body));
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
    await vault.process(tFile, (original) =>
        editNoteBody(original, (data) => {
            const lines = data.split("\n");
            const prose = [...proseIndices(lines)];
            const headingIndex = prose.find((i) => lines[i].trim() === heading.trim());

            if (headingIndex !== undefined) {
                if (reverse) {
                    lines.splice(headingIndex + 1, 0, message);
                } else {
                    const targetLevel = getHeadingLevel(lines[headingIndex]);
                    let sectionEnd = lines.length;

                    for (const i of prose) {
                        if (i <= headingIndex) continue;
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
        }),
    );
}
