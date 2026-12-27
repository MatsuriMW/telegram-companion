import { ActionTicketStore } from "../../channels/action-tickets";

const MAX_ENTRIES = 20;
const TTL_MS = 30 * 60 * 1000;

/**
 * In-memory single-use store holding recent long messages that auto-chat saved
 * as notes, so tapping the follow-up button can chat about the text without
 * modifying the written note.
 */
export class CaptureCorrections {
    private store = new ActionTicketStore<string>({ maxSize: MAX_ENTRIES, ttlMs: TTL_MS });

    keep(text: string): string {
        return this.store.issue(text, { singleUse: true });
    }

    take(id: string): string | undefined {
        return this.store.take(id) ?? undefined;
    }

    clear(): void {
        this.store.invalidate();
    }
}
