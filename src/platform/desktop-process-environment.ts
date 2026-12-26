// 桌面端调本机命令行用的几样 Node 模块（命令行后端、配音命令共用）。
// 在这里声明用到的那一点类型，不装 @types/node 也能过类型检查。

export interface NodeStream {
    on(event: "data", cb: (chunk: { toString(): string }) => void): void;
}
export interface NodeChild {
    stdout: NodeStream | null;
    stderr: NodeStream | null;
    stdin: { write(text: string): void; end(): void } | null;
    on(event: "error", cb: (e: Error) => void): void;
    on(event: "close", cb: (code: number | null) => void): void;
    kill(): void;
}
export interface NodeChildProcess {
    spawn: (
        bin: string,
        args: string[],
        opts: {
            cwd: string;
            env: Record<string, string | undefined>;
            windowsHide: true;
        },
    ) => NodeChild;
}
export interface NodeOs {
    homedir(): string;
    tmpdir(): string;
}
export interface NodePath {
    join(...parts: string[]): string;
    delimiter: string;
}

/** Node 模块只在桌面端有，用到时再取。 */
export function nodeRequire<T>(id: string): T {
    const req = (window as unknown as { require: (id: string) => unknown }).require;
    return req(id) as T;
}

export function buildCliEnv({
    platform,
    homedir,
    env,
}: {
    platform: string;
    homedir: string;
    env: Record<string, string | undefined>;
}): Record<string, string | undefined> {
    const isWin = platform === "win32";
    const delim = isWin ? ";" : ":";
    const sep = isWin ? "\\" : "/";
    const joinSegs = (base: string, ...parts: string[]) => {
        const cleanBase = base.replace(/[\\/]+$/, "");
        return [cleanBase, ...parts].join(sep);
    };
    const pathKey =
        Object.keys(env).find((k) => k.toLowerCase() === "path") ?? (isWin ? "Path" : "PATH");
    const extraDirs = (
        isWin
            ? [
                  homedir ? joinSegs(homedir, ".local", "bin") : "",
                  env.APPDATA ? joinSegs(env.APPDATA, "npm") : "",
              ]
            : [
                  homedir ? joinSegs(homedir, ".local", "bin") : "",
                  "/opt/homebrew/bin",
                  "/usr/local/bin",
                  "/usr/bin",
                  "/bin",
              ]
    ).filter(Boolean);
    const existing = String(env[pathKey] || "")
        .split(delim)
        .filter(Boolean);
    const seen = new Set<string>();
    const merged: string[] = [];
    for (const dir of [...extraDirs, ...existing]) {
        const key = isWin ? dir.toLowerCase() : dir;
        if (seen.has(key)) continue;
        seen.add(key);
        merged.push(dir);
    }
    return {
        ...env,
        [pathKey]: merged.join(delim),
    };
}

export function expandHomePath(p: string, homedir: string, platform = "darwin"): string {
    if (!p || !homedir) return p;
    if (p === "~") return homedir;
    if (platform === "win32") {
        if (/^~[\\/]/.test(p)) {
            return homedir.replace(/[\\/]+$/, "") + "\\" + p.slice(2).replace(/\//g, "\\");
        }
        return p;
    }
    return p.replace(/^~(?=\/)/, homedir);
}

/**
 * 给子进程的环境。必须拿真正的进程环境：打包进来的 grammy 网页版自带一个 process 替身，
 * 里面没有 HOME，命令行就找不到自己的登录。从 Dock 打开的 Obsidian 没有 shell 的 PATH，常见的几个目录补上。
 */
export function cliEnv(): Record<string, string | undefined> {
    const os = nodeRequire<NodeOs>("os");
    const proc = nodeRequire<{ env: Record<string, string | undefined>; platform: string }>(
        "process",
    );
    return buildCliEnv({
        platform: proc.platform,
        homedir: os.homedir(),
        env: proc.env,
    });
}

/** 开头的 ~/（或 Windows 的 ~\）换成家目录。 */
export function expandHome(p: string): string {
    const os = nodeRequire<NodeOs>("os");
    const proc = nodeRequire<{ platform: string }>("process");
    return expandHomePath(p, os.homedir(), proc.platform);
}
