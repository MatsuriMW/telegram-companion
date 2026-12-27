import { tagFirstLine, stampFirstLine } from "./annotate-first-line";
import { toListItems } from "./format-list-items";
import { type Vault, type App, type TFile, moment } from "obsidian";
import type { PluginSettings } from "../settings/plugin-settings";
import {
    insertMessageAfterHeading,
    insertMessageAtTop,
    insertMessage,
} from "./insert-note-content";
import { resolveMessageDestination } from "./resolve-note-destination";
import { getOrCreateNote } from "./get-or-create-note";
import type { MessageUpdate } from "../telegram/inbound-message";
import { placeTaskLines, pauseDoingTasks } from "./place-journal-tasks";
export class VaultWriter {
    constructor(
        private app: App,
        private vault: Vault,
        private settings: PluginSettings,
        /** Saves the settings; used once, to remember that the first message got in. */
        private save?: () => Promise<void>,
    ) {}

    getVault(): Vault {
        return this.vault;
    }

    /** End of day: tasks still in progress go back to TODO (needs the done-to-top plugin). */
    async pauseDoing(file: TFile): Promise<void> {
        await pauseDoingTasks(this.app, this.vault, file);
    }

    /** A custom command's line, appended to the end of a note of its own. */
    async appendToNote(path: string, content: string): Promise<void> {
        await insertMessage(this.vault, content, await getOrCreateNote(this.vault, path));
        await this.markSaved();
    }

    async insertMessageToVault(content: string, msg: MessageUpdate, { hasTime = false } = {}) {
        if (this.settings.as_list_items) content = toListItems(content);
        const destination = await resolveMessageDestination(this.app, this.settings, msg);
        const savedPath = destination.file;

        // Task lines are filed into their zone when done-to-top is installed.
        content = await placeTaskLines(this.app, this.vault, savedPath, content, msg?.date);
        if (!content.trim()) {
            await this.markSaved();
            return destination;
        }

        // What is left is not a task: note when it arrived, and whose words it is.
        if (this.settings.stamp_time && !hasTime) {
            content = stampFirstLine(
                content,
                moment(msg?.date ? msg.date * 1e3 : Date.now()).format("HH:mm"),
            );
        }
        const forwardTag = (this.settings.forward_tag ?? "").trim();
        if (msg?.forward_origin) {
            if (forwardTag) content = tagFirstLine(content, forwardTag);
            // The configured forward tag is optional and can change after capture.
            content = content.replace(
                /^.*#(?:决策|decision)\s+.*$/gim,
                (line) => line + " <!-- forwarded -->",
            );
        }

        await this.writeContent(content, savedPath);
        return destination;
    }

    async insertBookmark(content: string, msg: MessageUpdate) {
        const destination = await resolveMessageDestination(this.app, this.settings, msg);
        await this.writeContent(content, destination.file);
    }

    private async writeContent(content: string, savedPath: TFile) {
        if (this.settings.insert_after_heading && this.settings.target_heading) {
            await insertMessageAfterHeading(
                this.vault,
                content,
                savedPath,
                this.settings.target_heading,
                this.settings.reverse_order,
            );
        } else if (this.settings.reverse_order) {
            await insertMessageAtTop(this.vault, content, savedPath);
        } else {
            await insertMessage(this.vault, content, savedPath);
        }
        await this.markSaved();
    }
    private async markSaved() {
        if (!this.settings.first_message_saved) {
            this.settings.first_message_saved = true;
            await this.save?.();
        }
    }
}
