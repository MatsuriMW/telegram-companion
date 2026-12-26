export function esc(s: unknown): string {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
// Telegram 只认少数 HTML 标签；模型偶尔写出 Markdown 的 **粗体**，顺手换掉
export function tgHtml(s: string): string {
    return s
        .replace(/^```\w*\n?|```$/g, "")
        .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
        .replace(/<br\s*\/?>/g, "\n")
        .trim();
}
