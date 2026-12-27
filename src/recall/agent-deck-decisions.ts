// A brief and an unrelated list of hit IDs cannot prove attribution. Match each ID to one row.
export function agentDeckHits(ids: unknown, rows: unknown[]) {
    if (!Array.isArray(ids) || ids.length !== rows.length) return false;
    const unique = new Set<unknown>(ids);
    return (
        unique.size === ids.length &&
        rows.every(
            (row) => !!row && typeof row === "object" && "id" in row && unique.delete(row.id),
        )
    );
}
