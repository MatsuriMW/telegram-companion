import { snapshotReader, type Feed } from "./authorized-snapshot";
import { decisionSearch, type Reader, type Query } from "./decision-search";
import type { PrivateCommand } from "../commands/private-command";
import type { PrivateTools } from "../settings/private-tools";

export async function querySources(
    command: PrivateCommand,
    query: Query,
    tools: PrivateTools,
    journal: Reader["read"],
    load: (source: Feed, path: string) => Promise<string>,
    liveAgentDeck?: Reader["read"],
) {
    const input = (source: Feed) => ({
        path: tools[source],
        userId: tools.userId,
        load: () => load(source, tools[source]),
    });
    const sources: Reader[] = [];
    if (command === "wait") {
        if (tools.pending) sources.push(snapshotReader("pending", input("pending")));
        return decisionSearch(query, sources);
    }
    if (liveAgentDeck) sources.push({ source: "agentDeck", read: liveAgentDeck });
    if (tools.journal) sources.push({ source: "journal", read: journal });
    if (command === "recall" || command === "brief" || command === "assess") {
        if (tools.agentDeck) sources.push(snapshotReader("agentDeck", input("agentDeck")));
        if (command === "recall" && tools.reed) sources.push(snapshotReader("reed", input("reed")));
        if (tools.nowledge) sources.push(snapshotReader("nowledge", input("nowledge")));
    }
    return decisionSearch(query, sources);
}
