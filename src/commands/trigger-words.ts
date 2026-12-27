export function splitTriggers(text: string): string[] {
    return String(text || "")
        .split(/[,，、\n]+/)
        .map((word) => word.trim())
        .filter(Boolean);
}

export function triggerWords(text: string): string[] {
    return splitTriggers(text).map((word) => word.toLowerCase());
}
