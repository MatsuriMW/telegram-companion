import { thinkingStages, type ReplyProgress } from "../delivery/show-progress";
import type { TextAction } from "../../dispatch/choose-text-action";
import type { NotifyPlugin } from "../../integrations/nautilus-notify";
import { tr } from "../../localization/select-interface-language";
import type { Context } from "grammy";

export async function executeReminder(
    ctx: Context,
    nn: NotifyPlugin,
    progress: ReplyProgress,
    command: Extract<TextAction, { kind: "reminder" }>["command"],
) {
    switch (command) {
        case "workout": {
            await nn.pushWorkout?.();
            return;
        }
        case "stale": {
            if (!(await nn.pushStale?.()))
                await ctx.reply(
                    tr(
                        `👍 今天日记里没有拖了 ${nn.settings.staleDays} 天以上的事`,
                        `👍 Nothing in today's note has been put off for more than ${nn.settings.staleDays} days`,
                    ),
                );
            return;
        }
        case "cards": {
            if (!(await nn.pushCards?.()))
                await ctx.reply(
                    tr(
                        "🃏 现在没有到期的卡（或者 Anki 没开着，数不了）",
                        "🃏 No cards due right now (or Anki isn't open, so they can't be counted)",
                    ),
                );
            return;
        }
        case "insight": {
            await progress.withThinking(ctx, thinkingStages("week"), async () => {
                await nn.pushInsight?.(true);
                return null;
            });
            return;
        }
    }
}
