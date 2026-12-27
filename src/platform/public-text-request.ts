import { nodeRequire } from "./desktop-process-environment";

export interface PublicReply {
    status: number;
    body: string;
    location?: string;
}
export type PublicRequest = (url: string, signal: AbortSignal) => Promise<PublicReply>;
export const byteLimit = 96 * 1024;

const ALLOWED_PUBLIC_HOSTS = new Set([
    "api.github.com",
    "raw.githubusercontent.com",
    "publish.x.com",
    "publish.twitter.com",
]);

function parseIPv4(address: string): number[] | null {
    const octets = address.split(".").map(Number);
    if (octets.length !== 4 || octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255))
        return null;
    return octets;
}

export function publicIPv4(address: string) {
    const octets = parseIPv4(address);
    if (!octets) return false;
    const [a, b] = octets;
    return (
        a > 0 &&
        a < 224 &&
        a !== 10 &&
        a !== 127 &&
        !(a === 100 && b >= 64 && b <= 127) &&
        !(a === 169 && b === 254) &&
        !(a === 172 && b >= 16 && b <= 31) &&
        !(a === 192 && [0, 88, 168].includes(b)) &&
        !(a === 198 && [18, 19, 51].includes(b)) &&
        !(a === 203 && b === 0)
    );
}

/** RFC 2544 benchmarking range used by TUN Fake-IP proxies (Clash/Mihomo/Surge/Sing-box). */
export function isFakeIpProxyIPv4(address: string) {
    const octets = parseIPv4(address);
    if (!octets) return false;
    const [a, b] = octets;
    return a === 198 && (b === 18 || b === 19);
}

export function allowedPublicEndpoint(raw: string): boolean {
    if (/^https:\/\/[^/?#]*:\d/i.test(raw)) return false;
    let parsed: URL;
    try {
        parsed = new URL(raw);
    } catch {
        return false;
    }
    return (
        parsed.protocol === "https:" &&
        parsed.port === "" &&
        parsed.username === "" &&
        parsed.password === "" &&
        ALLOWED_PUBLIC_HOSTS.has(parsed.hostname.toLowerCase())
    );
}

// No cookie jar, ambient browser credentials or automatic redirect handling.
export const publicTextRequest: PublicRequest = (url, signal) => {
    if (!allowedPublicEndpoint(url)) return Promise.reject(Error("Invalid destination"));
    const { Buffer } = nodeRequire<typeof import("buffer")>("buffer");
    const https = nodeRequire<typeof import("https")>("https");
    const dns = nodeRequire<typeof import("dns")>("dns");
    const accept = url.startsWith("https://api.github.com/")
        ? "application/vnd.github.raw+json"
        : url.startsWith("https://raw.githubusercontent.com/")
          ? "text/plain"
          : "application/json";
    return new Promise((resolve, reject) => {
        const req = https.get(
            url,
            {
                agent: false,
                signal,
                family: 4,
                headers: {
                    "User-Agent": "Telegram-Companion",
                    Accept: accept,
                },
                lookup: (host, _opts, done) =>
                    dns.lookup(host, { family: 4 }, (err, address) => {
                        if (
                            err ||
                            !ALLOWED_PUBLIC_HOSTS.has(host.toLowerCase()) ||
                            (!publicIPv4(address) && !isFakeIpProxyIPv4(address))
                        )
                            return done(err || Error("Invalid destination"), "", 4);
                        done(null, address, 4);
                    }),
            },
            (response) => {
                let size = 0;
                const chunks: Buffer[] = [];
                response.on("data", (chunk: Buffer) => {
                    size += chunk.length;
                    if (size > byteLimit) response.destroy(Error("Body too large"));
                    else chunks.push(chunk);
                });
                response.on("error", reject);
                response.on("end", () =>
                    resolve({
                        status: response.statusCode ?? 0,
                        body: Buffer.concat(chunks).toString("utf8"),
                        location: response.headers.location,
                    }),
                );
            },
        );
        req.on("error", reject);
    });
};
