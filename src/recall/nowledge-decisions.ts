import type { Query } from "./decision-search";

function normalizeQuestion(text: string): string {
    return text.trim().replace(/^@/, "").toLowerCase().split(/\s+/).filter(Boolean).join(" ");
}

export function knownQuestion(questions: unknown, query: Query) {
    if (!Array.isArray(questions)) return false;
    const key = [query.project, ...query.terms].filter(Boolean).join(" ");
    if (!key) return false;
    return questions.some(
        (text: unknown) => typeof text === "string" && normalizeQuestion(text) === key,
    );
}
