const firstEmoji = (l: string) => (/^\p{Extended_Pictographic}/u.exec(l) || [""])[0];

export function mergeChatFacts(previous: string[], changed: string[]) {
    const result = [...previous];
    for (const line of changed) {
        const key = firstEmoji(line);
        const index = key ? result.findIndex((item) => firstEmoji(item) === key) : -1;
        if (index >= 0) result[index] = line;
        else result.push(line);
    }
    return result.slice(-12);
}
