export type TurnResult<T> = { cancelled: true } | { cancelled: false; value: T };

interface Waiter<T> {
    resolve: (result: TurnResult<T>) => void;
    reject: (err: unknown) => void;
}

/**
 * Serializes chat turns: the first message runs immediately with zero delay;
 * messages arriving while a turn is in flight are merged with newlines into one
 * follow-up turn. Superseded waiters resolve as cancelled so replies are sent once.
 */
export class ChatTurnQueue {
    private running = false;
    private pendingTexts: string[] = [];
    private pendingWaiters: Waiter<unknown>[] = [];
    private runFn: ((text: string) => Promise<unknown>) | null = null;

    enqueue<T>(text: string, run: (mergedText: string) => Promise<T>): Promise<TurnResult<T>> {
        if (!this.running) {
            return this.startTurn(text, run);
        }
        return new Promise<TurnResult<T>>((resolve, reject) => {
            this.pendingTexts.push(text);
            this.pendingWaiters.push({
                resolve: resolve as (result: TurnResult<unknown>) => void,
                reject,
            });
            this.runFn = run;
        });
    }

    clear(): void {
        this.pendingTexts = [];
        const waiters = this.pendingWaiters.splice(0);
        this.runFn = null;
        for (const waiter of waiters) {
            waiter.resolve({ cancelled: true });
        }
    }

    private startTurn<T>(
        text: string,
        run: (mergedText: string) => Promise<T>,
    ): Promise<TurnResult<T>> {
        this.running = true;
        return new Promise<TurnResult<T>>((resolve, reject) => {
            this.execute(text, run, {
                resolve: resolve as (result: TurnResult<unknown>) => void,
                reject,
            });
        });
    }

    private execute(
        text: string,
        run: (mergedText: string) => Promise<unknown>,
        waiter: Waiter<unknown>,
    ): void {
        run(text)
            .then(
                (value) => waiter.resolve({ cancelled: false, value }),
                (err: unknown) => waiter.reject(err),
            )
            .finally(() => {
                if (this.pendingTexts.length === 0 || !this.runFn) {
                    this.running = false;
                    return;
                }
                const nextText = this.pendingTexts.join("\n");
                const waiters = this.pendingWaiters.splice(0);
                const nextRun = this.runFn;
                this.pendingTexts = [];
                this.runFn = null;
                // Only the final waiter delivers the merged reply; earlier ones cancel silently.
                const owner = waiters.pop()!;
                for (const superseded of waiters) {
                    superseded.resolve({ cancelled: true });
                }
                this.execute(nextText, nextRun, owner);
            });
    }
}
