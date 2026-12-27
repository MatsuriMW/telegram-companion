import type {
    ChannelAdapter,
    ChannelHealth,
    ChannelPlatform,
    CommandMenuEntry,
} from "./channel-contract";

export class ChannelRegistry {
    private adapters = new Map<ChannelPlatform, ChannelAdapter>();

    register(adapter: ChannelAdapter): void {
        this.adapters.set(adapter.platform, adapter);
    }

    unregister(platform: ChannelPlatform): void {
        this.adapters.delete(platform);
    }

    get(platform: ChannelPlatform): ChannelAdapter | null {
        return this.adapters.get(platform) ?? null;
    }

    list(): ChannelAdapter[] {
        return [...this.adapters.values()];
    }

    healths(): ChannelHealth[] {
        return this.list().map((adapter) => adapter.getHealth());
    }

    async syncCommands(entriesFor: (adapter: ChannelAdapter) => CommandMenuEntry[]): Promise<void> {
        await Promise.all(
            this.list()
                .filter((adapter) => adapter.capabilities.commandMenuSync)
                .map((adapter) => adapter.syncCommands(entriesFor(adapter)).catch(() => {})),
        );
    }

    async stopAll(): Promise<void> {
        await Promise.all(this.list().map((adapter) => adapter.stop().catch(() => {})));
    }
}
