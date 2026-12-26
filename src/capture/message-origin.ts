import type { User } from "grammy/types";
import type { MessageUpdate } from "../telegram/inbound-message";
interface ForwardOriginInfo {
    origin_name: string;
    origin_username?: string;
    origin_link?: string;
}

export function getForwardOrigin(msg: MessageUpdate): ForwardOriginInfo | null {
    if (!msg.forward_origin) {
        return null;
    }

    const { type } = msg.forward_origin;

    switch (type) {
        case "user":
            return {
                origin_name: getUserName(msg.forward_origin.sender_user),
                origin_username: msg.forward_origin.sender_user.username ?? "",
            };

        case "hidden_user":
            return {
                origin_name: msg.forward_origin.sender_user_name,
                origin_username: "",
            };

        case "channel": {
            const chat = msg.forward_origin.chat;
            return {
                origin_name: chat.title,
                origin_username: chat.username ?? "",
                origin_link: chat.username
                    ? `https://t.me/${chat.username}/${msg.forward_origin.message_id}`
                    : `https://t.me/c/${String(chat.id).replace("-100", "")}/${msg.forward_origin.message_id}`,
            };
        }

        case "chat": {
            const chat = msg.forward_origin.sender_chat;
            if (chat.type === "private") {
                return {
                    origin_name: formatPrivateChatName(chat),
                    origin_username: "",
                };
            }
            if (chat.type === "group" || chat.type === "supergroup") {
                return {
                    origin_name: chat.title,
                    origin_username: "",
                };
            }
            return null;
        }

        default:
            return null;
    }
}

function formatPrivateChatName(chat: { first_name?: string; last_name?: string }): string {
    const firstName = chat.first_name ?? "";
    const lastName = chat.last_name ? ` ${chat.last_name}` : "";
    return `${firstName}${lastName}`.trim() || "Unknown";
}

function getUserName(user: User): string {
    const lastName = user.last_name ? ` ${user.last_name}` : "";
    return `${user.first_name}${lastName}`;
}

export function getSenderName(msg: MessageUpdate): string {
    if (msg.from) {
        return getUserName(msg.from);
    }
    return msg.chat.title ?? "Unknown";
}
