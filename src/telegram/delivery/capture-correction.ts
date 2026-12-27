const MAX_ENTRIES = 20;
const TTL_MS = 30 * 60 * 1000;

interface Entry {
    text: string;
    expires: number;
}

/**
 * In-memory single-use store holding recent long messages that auto-chat saved
 * as notes, so tapping the follow-up button can chat about the text without
 * modifying the written note.
 */
export class CaptureCorrections {
    private entries = new Map<string, Entry>();

    keep(text: string): string {
        const now = Date.now();
        for (const [key, entry] of this.entries) {
            if (entry.expires <= now) this.entries.delete(key);
        }
        while (this.entries.size >= MAX_ENTRIES) {
            const first = this.entries.keys().next();
            if (first.done) break;
            this.entries.delete(first.value);
        }
        const id = crypto.randomUUID();
        this.entries.set(id, { text, expires: now + TTL_MS });
        return id;
    }

    take(id: string): string | undefined {
        const entry = this.entries.get(id);
        this.entries.delete(id);
        if (!entry || entry.expires <= Date.now()) return undefined;
        return entry.text;
    }

    clear(): void {
        this.entries.clear();
    }
}
