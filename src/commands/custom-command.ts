/** A trigger the user picked, and what it does. */
export interface CustomCommand {
    /** Trigger words, separated by commas. One starting with "/" also goes into Telegram's "/" menu. */
    words: string;
    /** alias: same as a built-in command · note: save the words after the trigger to a note · ask: ask the model with `prompt`. */
    kind: "alias" | "note" | "ask";
    /** For alias: the key of the built-in command (see builtins()). */
    target: string;
    /** For note: the note to append to; empty = where messages are normally saved. */
    path: string;
    /** For note: the line written, with {{text}}, {{time}} and {{date}}. */
    format: string;
    /** For ask: what to ask; {{text}} is the words after the trigger. */
    prompt: string;
}
