import {
    CONTEXT_BRIDGE_DEFAULTS,
    restoreContextBridge,
    type ContextBridgeSettings,
} from "./context-bridge-settings";
import { PRIVATE_DEFAULTS, restorePrivateTools, type PrivateTools } from "./private-tools";
import { RUNTIME_STATE_KEYS, type StoredRuntimeState } from "./companion-runtime-state";
import type { CustomCommand } from "../commands/custom-command";
import { defaultCompanionSettings, type CompanionSettings } from "./companion-settings";

export const SETTINGS_SCHEMA_VERSION = 2;

export type ActionAfterReception = "react" | "delete";

export interface PluginSettings {
    schemaVersion: number;
    token: string;
    allow_users: string[];
    download_dir: string;
    download_media: boolean;
    /**
     * How wide an embedded image is shown, as a percentage of the width it would
     * take up on its own. 100 leaves the embed without a width.
     */
    image_scale: number;
    message_template: string;
    markdown_escaper: boolean;
    is_custom_file: boolean;
    custom_file_path: string;
    disable_auto_reception: boolean;
    reverse_order: boolean;
    remove_formatting: boolean;
    run_after_sync: boolean;
    daily_note_time_cutoff: string; // Format: "HH:MM" (24-hour format)
    insert_after_heading: boolean;
    target_heading: string;
    action_after_reception: ActionAfterReception;
    /** Turn every top-level line of a message into a list item ("- "). */
    as_list_items: boolean;
    /** Put the time a message arrived in front of its first line ("**14:05** text"). */
    stamp_time: boolean;
    /** Appended to the first line of a forwarded message (e.g. "#quote"); empty = off. */
    forward_tag: string;
    /** Optional desktop command template (containing `{in}`) for transcribing Telegram voice messages. */
    stt_command: string;
    custom_commands: CustomCommand[];
    /** The owner's private chat id, recorded on their first message so the bot can message them first. */
    owner_chat_id?: number;
    /** A message has been written into the vault at least once (the setup checklist ticks it off). */
    first_message_saved?: boolean;
    /** The model test in the settings has succeeded at least once (setup checklist). */
    model_tested?: boolean;
    privateTools: PrivateTools;
    contextBridge: ContextBridgeSettings;
    companion: CompanionSettings;
}

export const defaultPluginSettings = (): PluginSettings => ({
    schemaVersion: SETTINGS_SCHEMA_VERSION,
    token: "",
    allow_users: [],
    download_dir: "/assets",
    download_media: false,
    image_scale: 100,
    markdown_escaper: false,
    message_template: "{{{text}}}",
    is_custom_file: false,
    custom_file_path: "Telegram-Inbox.md",
    disable_auto_reception: false,
    reverse_order: false,
    remove_formatting: false,
    run_after_sync: true,
    daily_note_time_cutoff: "00:00",
    insert_after_heading: false,
    target_heading: "## Inbox",
    action_after_reception: "react",
    as_list_items: false,
    stamp_time: false,
    forward_tag: "",
    stt_command: "",
    custom_commands: [],
    privateTools: PRIVATE_DEFAULTS,
    contextBridge: CONTEXT_BRIDGE_DEFAULTS,
    companion: defaultCompanionSettings(),
});

export type StoredSettings = Partial<
    Omit<PluginSettings, "companion" | "privateTools" | "contextBridge">
> & {
    privateTools?: Partial<PrivateTools>;
    contextBridge?: Partial<ContextBridgeSettings>;
    companion?: Partial<CompanionSettings> & StoredRuntimeState;
    marker?: string;
};

export function restoreSettings(stored: StoredSettings | null): PluginSettings {
    const defaults = structuredClone(defaultPluginSettings());
    const { companion, ...settings } = stored ?? {};
    delete settings.marker;
    const cleanCompanion: Record<string, unknown> = { ...companion };
    for (const key of RUNTIME_STATE_KEYS) delete cleanCompanion[key];
    delete cleanCompanion.weeklySent;
    const restored: PluginSettings = {
        ...defaults,
        ...settings,
        schemaVersion: SETTINGS_SCHEMA_VERSION,
        privateTools: restorePrivateTools(settings.privateTools),
        contextBridge: restoreContextBridge(settings.contextBridge),
        companion: { ...defaults.companion, ...(cleanCompanion as Partial<CompanionSettings>) },
    };
    if (typeof restored.stt_command !== "string") restored.stt_command = "";
    if (restored.first_message_saved === undefined && restored.owner_chat_id)
        restored.first_message_saved = true;
    if (!restored.allow_users.length) delete restored.owner_chat_id;
    if (!restored.allow_users.includes(restored.privateTools.userId))
        restored.privateTools.userId = "";
    return restored;
}
