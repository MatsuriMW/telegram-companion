import type { TGInboxSettings } from "./plugin-settings";
// Obsidian writes the entire object. A delayed write must never finish after a newer checkpoint.
export function serialSettingsWriter(write: (snapshot: TGInboxSettings) => Promise<void>) {
    let tail = Promise.resolve();
    return (settings: TGInboxSettings) => {
        const snapshot = structuredClone(settings);
        const saved = tail.then(() => write(snapshot));
        tail = saved.catch(() => {});
        return saved;
    };
}
