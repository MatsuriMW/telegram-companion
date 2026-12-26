import { type Context, Composer } from "grammy";

export function createRecordUpdateIdMiddleware(
    updateIdCallback: (updateId: number) => void,
): Composer<Context> {
    return new Composer().use(async (ctx: Context, next) => {
        const updateId = ctx.update?.update_id;
        if (updateId) {
            updateIdCallback(updateId);
        }
        await next();
    });
}
