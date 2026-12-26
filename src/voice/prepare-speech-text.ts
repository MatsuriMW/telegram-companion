const EMOJI =
    /[\u{1F000}-\u{1FAFF}\u{2190}-\u{21FF}\u{2300}-\u{23FF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]|\u{FE0F}|\u{200D}|\u{20E3}/gu;
const END = /[。！？!?…，,；;：:.~～]$/;

/** 回复里念不出来的去掉（HTML、链接、emoji、列表符号）；不带标点的行尾补个句号，念的时候才会停。 */
export function speakable(html: string): string {
    return html
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<[^>]+>/g, "")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&amp;/g, "&")
        .replace(/https?:\/\/\S+/g, "")
        .replace(EMOJI, "")
        .split("\n")
        .map((l) =>
            l
                .replace(/^\s*(?:[-•·*]|\d+[.、)）])\s*/, "")
                .replace(/[ \t]{2,}/g, " ")
                .trim(),
        )
        .filter(Boolean)
        .map((l) => (END.test(l) ? l : l + "。"))
        .join("\n");
}
