import { installed } from "../integrations/installed-plugin";
import { Notice, App } from "obsidian";
import { tr } from "../localization/select-interface-language";
// Obsidian Sync and the two Remotely plugins are read through fields that are
// not part of the public typings; these interfaces list only what is used here.
interface ObsidianSync {
    syncStatus?: string;
    on(name: "status-change", cb: () => void): void;
    off(name: "status-change", cb: () => void): void;
}

interface RemotelySave {
    settings: { initRunAfterMilliseconds?: number };
    isSyncing?: boolean;
}

interface RemotelySync {
    settings: { initRunAfterMilliseconds?: number };
    syncStatus?: string;
}

type AppInternals = App & {
    internalPlugins?: { plugins?: { sync?: { instance?: ObsidianSync } } };
};

export function runAfterSync(app: App, signal: AbortSignal, ready: () => void) {
    const save = getRemotelySave(app);
    const remote = getRemotelySync(app);
    const sync = getSync(app);
    let remaining = [save, remote, sync].filter(Boolean).length;
    if (!remaining) return ready();
    function done() {
        if (!signal.aborted && --remaining === 0) ready();
    }
    function waitForIdle(delay: number | undefined, idle: () => boolean) {
        if (!delay) return done();
        const check = () => {
            if (idle()) done();
            else timer = window.setTimeout(check, 500);
        };
        let timer = window.setTimeout(check, delay + 500);
        signal.addEventListener("abort", () => window.clearTimeout(timer), { once: true });
    }
    new Notice(tr("等待同步完成……", "Waiting for sync to finish…"));
    if (save) waitForIdle(save.settings.initRunAfterMilliseconds, () => !save.isSyncing);
    if (remote)
        waitForIdle(remote.settings.initRunAfterMilliseconds, () => remote.syncStatus === "idle");
    if (sync) {
        const remove = () => sync.off("status-change", check);
        const check = () => {
            if (sync.syncStatus?.toLowerCase() !== "fully synced") return;
            remove();
            signal.removeEventListener("abort", remove);
            done();
        };
        sync.on("status-change", check);
        signal.addEventListener("abort", remove, { once: true });
        check();
    }
}

function getRemotelySave(app: App): RemotelySave | null {
    return installed<RemotelySave>(app, "remotely-save");
}

function getRemotelySync(app: App): RemotelySync | null {
    return installed<RemotelySync>(app, "remotely-secure");
}

function getSync(app: App): ObsidianSync | null {
    const sync = (app as AppInternals).internalPlugins?.plugins?.sync?.instance;
    return sync && sync.syncStatus?.toLowerCase() !== "uninitialized" ? sync : null;
}

export function getSyncStatus(app: App): {
    obsidianSync: boolean;
    remotelySave: boolean;
    remotelySync: boolean;
} {
    const sync = getSync(app);
    const remotely_save = getRemotelySave(app);
    const remotely_sync = getRemotelySync(app);
    return {
        obsidianSync: !!sync,
        remotelySave: !!remotely_save,
        remotelySync: !!remotely_sync,
    };
}
