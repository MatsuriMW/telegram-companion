import {
    available,
    buildChannelHelp,
    channelMenuCommands,
    commandAvailability,
    type Availability,
    type CommandContext,
} from "../../dispatch/command-availability";
import { TELEGRAM_CAPABILITIES } from "../telegram-channel-adapter";
import type { OutboundMessage } from "../../channels/channel-contract";

export { available, commandAvailability };
export type { Availability, CommandContext };

export function telegramCommands(
    plugin: CommandContext,
): { command: string; description: string }[] {
    return channelMenuCommands(plugin, TELEGRAM_CAPABILITIES);
}

export function helpDocument(plugin: CommandContext): OutboundMessage {
    return buildChannelHelp(plugin, TELEGRAM_CAPABILITIES);
}
