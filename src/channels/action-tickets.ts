export interface ActionTicket<T> {
    id: string;
    payload: T;
    expiresAt: number;
    singleUse: boolean;
    messageId?: string;
    valid?: () => boolean;
}

export interface ActionTicketOptions {
    ttlMs?: number;
    maxSize?: number;
}

const DEFAULT_TTL_MS = 5 * 60 * 1000;
const DEFAULT_MAX_SIZE = 24;

function shortToken(): string {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
        return crypto.randomUUID().replace(/-/g, "").slice(0, 12);
    }
    return Math.random().toString(36).slice(2, 14);
}

/**
 * Bounded, expiring, platform-agnostic store for interactive button payloads.
 * Short IDs keep callback payloads well under Telegram's 64-byte limit while
 * mapping cleanly to Feishu card action values.
 */
export class ActionTicketStore<T> {
    private entries = new Map<string, ActionTicket<T>>();
    private readonly ttlMs: number;
    private readonly maxSize: number;

    constructor(options?: ActionTicketOptions) {
        this.ttlMs = options?.ttlMs ?? DEFAULT_TTL_MS;
        this.maxSize = options?.maxSize ?? DEFAULT_MAX_SIZE;
    }

    issue(
        payload: T,
        opts?: { singleUse?: boolean; messageId?: string; valid?: () => boolean; ttlMs?: number },
    ): string {
        const now = Date.now();
        this.prune(now);
        while (this.entries.size >= this.maxSize) {
            const [oldest] = this.entries.keys();
            if (oldest === undefined) break;
            this.entries.delete(oldest);
        }
        let id = shortToken();
        while (this.entries.has(id)) id = shortToken();
        this.entries.set(id, {
            id,
            payload,
            expiresAt: now + (opts?.ttlMs ?? this.ttlMs),
            singleUse: opts?.singleUse ?? true,
            messageId: opts?.messageId,
            valid: opts?.valid,
        });
        return id;
    }

    bindMessageId(id: string, messageId: string): void {
        const ticket = this.entries.get(id);
        if (ticket) ticket.messageId = messageId;
    }

    peek(id: string, messageId?: string): T | null {
        const now = Date.now();
        const ticket = this.entries.get(id);
        if (!ticket) return null;
        if (now >= ticket.expiresAt || (ticket.valid && !ticket.valid())) {
            this.entries.delete(id);
            return null;
        }
        if (ticket.messageId !== undefined && ticket.messageId !== messageId) return null;
        return ticket.payload;
    }

    take(id: string, messageId?: string): T | null {
        const value = this.peek(id, messageId);
        if (value === null) return null;
        const ticket = this.entries.get(id);
        if (ticket?.singleUse) this.entries.delete(id);
        return value;
    }

    invalidate(): void {
        this.entries.clear();
    }

    private prune(now: number): void {
        for (const [id, ticket] of this.entries) {
            if (now >= ticket.expiresAt || (ticket.valid && !ticket.valid())) {
                this.entries.delete(id);
            }
        }
    }
}
