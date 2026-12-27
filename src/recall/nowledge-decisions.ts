import { queryOf, type Query } from "./decision-search";

export function knownQuestion(questions: unknown, query: Query) {
    if (!query.project || !Array.isArray(questions)) return false;
    const key = [query.project, ...query.terms].join(" ");
    return questions.some((text: unknown) => {
        if (typeof text !== "string") return false;
        const { project, terms } = queryOf(text);
        return [project, ...terms].join(" ") === key;
    });
}
