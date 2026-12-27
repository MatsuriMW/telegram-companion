import { snapshotReader, type Feed } from "./authorized-snapshot";
import { decisionSearch, type Reader, type Query } from "./decision-search";
import type { PrivateTools } from "../settings/private-tools";

export async function querySources(
    query: Query,
    tools: PrivateTools,
    journal: Reader["read"],
    load: (source: Feed, path: string) => Promise<string>,
) {
    const input = (source: Feed) => ({
        path: tools[source],
        userId: tools.userId,
        load: () => load(source, tools[source]),
    });
    const sources: Reader[] = [];
    if (tools.journal) sources.push({ source: "journal", read: journal });
    if (tools.agentDeck) sources.push(snapshotReader("agentDeck", input("agentDeck")));
    if (tools.nowledge) sources.push(snapshotReader("nowledge", input("nowledge")));
    return decisionSearch(query, sources);
}
