export interface PrivateTools {
    userId: string;
    journal: boolean;
    assess: boolean;
    publicReads: boolean;
    weekly: boolean;
    excluded: string;
    agentDeck: string;
    nowledge: string;
    reed: string;
    pending: string;
}

export const PRIVATE_DEFAULTS: PrivateTools = {
    userId: "",
    journal: false,
    assess: false,
    publicReads: false,
    weekly: false,
    excluded: "",
    agentDeck: "",
    nowledge: "",
    reed: "",
    pending: "",
};

export function restorePrivateTools(stored?: Partial<PrivateTools>): PrivateTools {
    if (!stored || typeof stored !== "object" || Array.isArray(stored))
        return { ...PRIVATE_DEFAULTS };
    const result = { ...PRIVATE_DEFAULTS };
    for (const key of Object.keys(result) as (keyof PrivateTools)[]) {
        const value = stored[key];
        if (value === undefined) continue;
        if (typeof value !== typeof result[key]) return { ...PRIVATE_DEFAULTS };
        Object.assign(result, { [key]: value });
    }
    return result;
}
