import type { ChannelIdentity, ChannelPlatform } from "./channel-contract";

export function normalizeChannelId(raw: unknown): string {
    if (typeof raw === "number" && Number.isSafeInteger(raw)) return String(raw);
    if (typeof raw === "string") return raw.trim();
    return "";
}

export function formatIdentityKey(platform: ChannelPlatform, userId: string): string {
    return `${platform}:${userId.trim()}`;
}

export function parseIdentityKey(
    raw: string,
    defaultPlatform: ChannelPlatform = "telegram",
): { platform: ChannelPlatform; userId: string } | null {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const match = /^(telegram|feishu):(.+)$/i.exec(trimmed);
    if (match) {
        const userId = match[2].trim();
        if (!userId) return null;
        return {
            platform: match[1].toLowerCase() as ChannelPlatform,
            userId,
        };
    }
    return { platform: defaultPlatform, userId: trimmed };
}

export function isAllowlistedIdentity(
    identity: ChannelIdentity,
    allowUsers: readonly string[],
): boolean {
    const uid = identity.userId.trim();
    const cid = identity.chatId.trim();
    const name = identity.displayName?.replace(/^@/, "").toLowerCase() ?? "";
    const fullUser = formatIdentityKey(identity.platform, uid).toLowerCase();
    const fullChat = formatIdentityKey(identity.platform, cid).toLowerCase();

    for (const entry of allowUsers) {
        const norm = entry.trim().replace(/^@/, "").toLowerCase();
        if (!norm) continue;
        if (norm === fullUser || norm === fullChat) return true;
        if (
            identity.platform === "telegram" &&
            (norm === uid.toLowerCase() || norm === cid.toLowerCase())
        )
            return true;
        if (name && norm === name) return true;
    }
    return false;
}

export function isBoundPrivateIdentity(
    identity: ChannelIdentity,
    boundUserId: string,
    allowUsers: readonly string[],
    boundPlatform: ChannelPlatform = "telegram",
): boolean {
    if (identity.chatType !== "dm") return false;
    const target = boundUserId.trim();
    if (!target || identity.platform !== boundPlatform) return false;
    if (boundPlatform === "telegram" && !/^[1-9]\d*$/.test(target)) return false;
    if (identity.userId !== target || identity.chatId !== target) return false;
    return isAllowlistedIdentity(identity, allowUsers);
}
