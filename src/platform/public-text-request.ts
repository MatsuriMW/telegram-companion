import { nodeRequire } from "./desktop-process-environment";

export interface PublicReply {
    status: number;
    body: string;
    location?: string;
}
export type PublicRequest = (url: string, signal: AbortSignal) => Promise<PublicReply>;
export const byteLimit = 96 * 1024;

export function publicIPv4(address: string) {
    const octets = address.split(".").map(Number);
    if (octets.length !== 4 || octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255))
        return false;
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

// No cookie jar, ambient browser credentials or automatic redirect handling.
export const publicTextRequest: PublicRequest = (url, signal) => {
    const { Buffer } = nodeRequire<typeof import("buffer")>("buffer");
    const https = nodeRequire<typeof import("https")>("https");
    const dns = nodeRequire<typeof import("dns")>("dns");
    return new Promise((resolve, reject) => {
        const req = https.get(
            url,
            {
                agent: false,
                signal,
                family: 4,
                headers: {
                    "User-Agent": "Telegram-Companion",
                    Accept: url.startsWith("https://api.github.com/")
                        ? "application/vnd.github.raw+json"
                        : "application/json",
                },
                lookup: (host, _opts, done) =>
                    dns.lookup(host, { family: 4 }, (err, address) => {
                        if (err || !publicIPv4(address))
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
