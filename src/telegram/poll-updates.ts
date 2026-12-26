import type { Bot } from "grammy";

const DEFAULT_OFFSET = 1;
export class UpdatePoller {
    private offset = DEFAULT_OFFSET;
    constructor(private bot: Bot) {}
    record(id: number) {
        this.offset = id + 1;
    }
    async getUpdates(): Promise<void> {
        try {
            const offset = this.offset;
            const updates = await this.bot.api.getUpdates({ offset });

            for (const update of updates) {
                await this.bot.handleUpdate(update);
            }

            if (updates.length > 0 && this.offset > DEFAULT_OFFSET) {
                // Acknowledge the last update
                await this.bot.api.getUpdates({
                    offset: this.offset,
                    limit: 1,
                });
            }
        } catch (error) {
            console.error("Error getting updates:", error);
            throw error;
        }
    }
}
