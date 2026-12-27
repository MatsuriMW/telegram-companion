// Obsidian writes the entire object. A delayed write must never finish after a newer checkpoint.
export function serialSnapshotWriter<T>(write: (snapshot: T) => Promise<void>) {
    let tail = Promise.resolve();
    return (value: T) => {
        const snapshot = structuredClone(value);
        const saved = tail.then(() => write(snapshot));
        tail = saved.catch(() => {});
        return saved;
    };
}
