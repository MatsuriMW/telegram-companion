import type { Bot } from "grammy";

export class UpdatePoller {
    private offset = 1;
    private pending?: Promise<void>;
    private closed = false;

    constructor(private bot: Bot) {}

    getUpdates(): Promise<void> {
        if (this.closed || this.bot.isRunning()) return Promise.resolve();
        return (this.pending ??= this.fetchBatch().finally(() => {
            this.pending = undefined;
        }));
    }

    close() {
        this.closed = true;
    }

    private async fetchBatch() {
        await this.bot.init();
        if (this.closed) return;
        const updates = await this.bot.api.getUpdates({ offset: this.offset });
        for (const update of updates) {
            if (this.closed) return;
            await this.bot.handleUpdate(update);
            // Pairing and rejected updates also consume a position in Telegram's queue.
            this.offset = update.update_id + 1;
        }
        if (updates.length && !this.closed)
            await this.bot.api.getUpdates({ offset: this.offset, limit: 1 });
    }
}
