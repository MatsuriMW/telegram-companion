import { byteLimit, publicTextRequest, type PublicRequest } from "../platform/public-text-request";
import { bounded, clip } from "../recall/decision-search";
import { tr } from "../localization/select-interface-language";

export function publicSource(raw: string) {
    const post =
        /^https:\/\/(?:www\.)?(?:x|twitter)\.com\/([a-z0-9_]{1,15})\/status\/(\d{1,22})(?:\?[a-z0-9_=&%-]{1,160})?$/i.exec(
            raw,
        );
    if (post) {
        const origin = `https://x.com/${post[1]}/status/${post[2]}`;
        return {
            type: "post",
            id: "post:" + post[2],
            origin,
            endpoint:
                "https://publish.x.com/oembed?omit_script=true&url=" + encodeURIComponent(origin),
        } as const;
    }
    const repo =
        /^https:\/\/github\.com\/([a-z0-9][a-z0-9-]{0,38})\/([a-z0-9_-][a-z0-9_.-]{0,99})\/?(?:#readme)?$/i.exec(
            raw,
        );
    if (!repo) return null;
    const name = repo[1] + "/" + repo[2];
    return {
        type: "repo",
        id: "repo:" + name.toLowerCase(),
        origin: "https://github.com/" + name,
        endpoint: "https://api.github.com/repos/" + name + "/readme",
        fallbackEndpoint: "https://raw.githubusercontent.com/" + name + "/HEAD/README.md",
    } as const;
}
type Resource = NonNullable<ReturnType<typeof publicSource>>;

function extract(resource: Resource, body: string) {
    if (new TextEncoder().encode(body).length > byteLimit) throw Error("Size");
    if (resource.type === "repo") {
        if (/^\s*(?:<!doctype|<html|\{\s*"message")/i.test(body)) throw Error("Not a README");
        return { text: clip(body, 1200), links: [] };
    }
    const data = JSON.parse(body) as { html?: string; url?: string };
    if (!data.html || !data.url || publicSource(data.url)?.id !== resource.id)
        throw Error("Unknown post");
    const html = /<p\b[^>]*>([\s\S]*?)<\/p>/i.exec(data.html)?.[1];
    if (!html) throw Error("No post text");
    const links = [...html.matchAll(/href=["'](https:\/\/[^"'\s]+)["']/gi)].map((m) => m[1]);
    return {
        text: clip(
            html
                .replace(/<[^>]+>/g, " ")
                .replace(/&amp;/g, "&")
                .replace(/&#39;/g, "'")
                .replace(/&quot;/g, '"')
                .replace(/&lt;/g, "<")
                .replace(/&gt;/g, ">"),
            900,
        ),
        links,
    };
}

export async function readPublicSource(
    raw: string,
    request: PublicRequest = publicTextRequest,
    ms = 6500,
) {
    const root = publicSource(raw);
    const parts: { origin: string; text: string }[] = [];
    const gaps: string[] = [];
    const unavailable = tr(
        "未取得可核验的公开正文，请补充。",
        "No verified public text. Paste the text.",
    );
    if (!root) return { parts, gaps: [unavailable] };
    const abort = new AbortController();
    const seen = new Set<string>();
    const queue: Resource[] = [root];
    const read = async () => {
        while (queue.length && !abort.signal.aborted) {
            const item = queue.shift()!;
            if (seen.has(item.id)) continue;
            seen.add(item.id);
            try {
                let response = await request(item.endpoint, abort.signal);
                if ([301, 302, 303, 307, 308].includes(response.status)) {
                    const next = publicSource(response.location ?? "");
                    if (!next || next.id !== item.id) throw Error("Redirect rejected");
                    response = await request(next.endpoint, abort.signal);
                }
                if (item.type === "repo" && (response.status === 403 || response.status === 429)) {
                    response = await request(item.fallbackEndpoint, abort.signal);
                }
                if (response.status !== 200) throw Error("Unavailable");
                const { text, links } = extract(item, response.body);
                if (!text || abort.signal.aborted) throw Error("Missing content");
                parts.push({ origin: item.origin, text });
                for (const link of links) {
                    const next = publicSource(link);
                    if (!next || seen.has(next.id) || queue.some((i) => i.type === next.type))
                        continue;
                    if (next.type === "post" && item !== root) continue;
                    if (next.type === "repo" && [...seen].some((id) => id.startsWith("repo:")))
                        continue;
                    queue.push(next);
                }
            } catch {
                gaps.push(item.origin + " · " + unavailable);
            }
        }
    };
    try {
        await bounded(read(), ms);
    } catch {
        gaps.push(unavailable);
    } finally {
        abort.abort();
    }
    return { parts: [...parts], gaps: [...gaps] };
}
