export function sample(source: string, now = Date.now()) {
    return {
        version: 1,
        hitIds: ["e1"],
        source,
        audience: "1",
        revoked: false,
        refreshedAt: new Date(now - 5000).toISOString(),
        expiresAt: new Date(now + 60000).toISOString(),
        questions: ["unknown launch"],
        items: [
            {
                id: "e1",
                project: "Unknown",
                ref: "note-42",
                date: "2025-03-12",
                visibility: "shared",
                approved: true,
                revoked: false,
                state: source === "pending" ? "awaiting_decision" : "active",
                excerpt: "Launch in June",
            },
        ],
    };
}
