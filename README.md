# Telegram Companion

[中文说明](README.zh-CN.md) · [Getting started guide](docs/getting-started.en.md) · [Private tools & snapshot contract](docs/private-tools.md#english-snapshot-contract) · [Runtime specification (Chinese)](specs/SPEC.md) · [Verification](specs/verification.md)

**Contents**

- Start here: [What it does](#what-it-does) · [Screenshots](#screenshots) · [Installation](#installation) · [Quick start](#quick-start)
- Daily use: [Two modes and reliability](#two-modes-and-reliability) · [Commands](#commands) · [Custom commands and templates](#custom-commands-and-templates) · [Private tools (opt-in)](#private-tools-opt-in)
- Companion & memory: [Tasks, persona, catchphrases and the profile note](#tasks-persona-catchphrases-and-the-profile-note) · [Memory](#memory)
- Setup & extras: [Model backends](#model-backends) · [Voice: TTS replies and optional STT transcription](#voice-tts-replies-and-optional-stt-transcription) · [Works with Agent Deck, Nautilus Spiral and Nautilus Notify](#works-with-agent-deck-nautilus-spiral-and-nautilus-notify)
- Safety & more: [Security, privacy and network](#security-privacy-and-network) · [Requirements](#requirements) · [Feedback and updates](#feedback-and-updates) · [Credits and license](#credits-and-license)

A desktop Telegram bot for your Obsidian vault that does two things: everything you send lands in today's daily note, and when you want to talk, it answers as a companion who has read your recent notes. It maintains a compact profile note about you over time, and you choose the model behind it: Claude Code CLI, the Anthropic API, or any OpenAI-compatible endpoint (DeepSeek, OpenAI, OpenRouter, or a local Ollama).

Built on the community plugin [Telegram Inbox](https://github.com/icealtria/obsidian-telegram-inbox), it keeps the original inbox, media download and template features while adding dual capture/chat modes, personas, catchphrases, a profile note, switchable models with fallback, voice replies with optional desktop speech-to-text transcription, and opt-in private decision/assessment tools.

The settings UI and built-in bot messages follow Obsidian's interface language (Chinese or English). Model reply language is configured separately. Current release: **`1.5.2`** (requires desktop Obsidian **`1.5.11`** or later).

## What it does

| Your situation | What it does |
|---|---|
| An idea arrives and only your phone is at hand | Send text, photos, links or voice notes to your Telegram bot; they land straight in today's daily note |
| You want to talk without re-explaining your whole week | It reads your profile note and the last 7 days of daily notes before answering |
| AI chats repeat the same points | It remembers what it said in the last 24 hours and avoids repeating itself |
| Every AI sounds like customer support | Warm default persona, or write note-based personas and teach it your own catchphrases |
| It forgets facts from previous chats | Merges new facts into the profile note's *Recently* section and rewrites it every Sunday; long-term traits require your ✅ approval |
| You want a bedtime wrap-up | Say "睡了" (or `/summary`) for what got done and what to start with tomorrow |
| You want fast, flexible model choice | Switch anytime between Claude Code CLI, Anthropic API and OpenAI-compatible endpoints (including DeepSeek or local Ollama), with optional automatic fallback |
| You prefer speaking or listening on mobile | Optional TTS voice replies (🔊 button, every reply, or `/voice` mode) plus optional desktop STT transcription for incoming voice messages |
| You want to recall past decisions, project handoffs or assess links | Opt-in [private tools](#private-tools-opt-in) (`/wait`, `/brief`, `/recall`, `/assess`) bound to a single numeric Telegram ID, with optional Agent Deck & Nautilus Spiral context |

## Screenshots

<p>
  <img src="docs/images/telegram-chat.en.jpg" width="340" alt="Chat mode: asked for praise, it praises the things recorded in that day's daily note">
  <img src="docs/images/spiral-schedule.en.jpg" width="340" alt="Scheduled push: today's spiral schedule and what to do next">
</p>

**Left: chat mode.** The message was "Praise me! Look how much I got done today, and I sprained my ankle." Everything it praises comes from that day's daily note: shipping a backlinks panel at 4 a.m., working on a résumé, updating a skill, playing an hour of ball. It got the timeline backwards, corrected itself when told, and asked whether standing still hurts.

**Right: used together with [Nautilus Spiral](https://github.com/MatsuriMW/nautilus-spiral).** At fixed times each day it sends today's spiral to your phone: how much of the day has passed, remaining capacity, whether to-dos fit, and what to do next.

Both screenshots are real conversations from the author's daily use, translated from Chinese ([original screenshots](README.zh-CN.md#用起来是什么样)).

## Installation

Desktop only. The bot runs inside Obsidian on your computer, so Obsidian must stay open to receive and answer messages. Messages sent while your computer sleeps are picked up on wake.

- **Community plugins**: open **Settings → Community plugins → Browse**, search for **Telegram Companion**, install and enable it.
- **Manual install**: download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/MatsuriMW/telegram-companion/releases/latest) into `<your vault>/.obsidian/plugins/telegram-companion/`, then enable the plugin under **Settings → Community plugins**.

## Quick start

1. Message `@BotFather` in Telegram, run `/newbot`, and copy the bot token.
2. Open the plugin settings. The **Getting started** checklist tracks each step live. Paste the token into **Bot token** — after an 800 ms debounce it connects automatically (a **Restart** button sits beside it). The status line updates every 5 seconds with the real polling state (`polling`, `manual mode`, `retrying`, `409 conflict`, or invalid token).
3. **Pair**: the checklist shows a 6-digit pairing code. Open your bot in Telegram, tap **Start**, and send the code. Only allowlisted accounts are answered; you can also add Telegram usernames (without `@`) or numeric IDs directly.
4. Send any text, photo, link or voice message. It is written into today's daily note using the folder and format from Obsidian's **Daily notes** core plugin (or **Periodic Notes**).
5. Pick a backend under **Model** (see [Model backends](#model-backends)) and click the test button to confirm connectivity.
6. Send `/chat` to talk, `/record` to return to capture mode, and `/help` to list all active commands.

For a full walkthrough, see the [Getting started guide](docs/getting-started.en.md).

## Two modes and reliability

- **Record mode** (default): everything you send is saved to today's daily note (or your configured custom inbox note).
- **Chat mode**: replies follow the conversation without writing chat messages into your daily note.

Chat mode starts only when you clearly intend to talk:

- Send `/chat` or a standalone chat phrase (defaults: `chat mode`, `let's talk`, `let's chat`, `I want to ask you`, `can I ask you`; Chinese defaults include `对话模式`, `我们来对话吧`, `对话一下`, `我想问你`, `陪我聊聊`). It stays on until `/record` (or ending the day).
- Start a message with a chat phrase (e.g., `I want to ask you: what should I do first tomorrow?`) for an immediate reply.
- Reply directly to one of the bot's messages.
- Send a catchphrase with **Then chat** enabled (enabled on the default greeting).

Chat phrases are editable under **Phrases that start chat mode** (punctuation like `??` works too). Mood lines alone ("so tired", "nailed it") stay in record mode unless you are already chatting. Auto-started chats return to record mode after 20 minutes of silence (configurable) and notify you.

Built-in reliability:

- **Polling health & recovery**: startup transient errors retry with `5s → 15s → 30s → 60s` backoff; `409 Conflict` and `401 Unauthorized` stop retrying immediately and surface a deduplicated desktop notice.
- **Queued & merged rapid messages**: sending several messages while a reply is generating merges them into one follow-up turn so conversation history is never overwritten.
- **Long messages in auto-chat**: messages over 100 characters are saved as notes with a quiet notice and a one-tap **Actually, chat about this** button that answers in chat without editing or deleting the saved note.
- **Safe HTML delivery**: outgoing HTML is sanitized against an allowlist, split cleanly across 4000-character boundaries with balanced tags, and falls back to plain text on Telegram `400` parse errors.
- **Attachment safety**: duplicate filenames get `-2`..`-99` suffixes; files above Telegram's 20 MB Bot API limit report the cap directly; failed downloads always preserve the original Telegram message even when auto-delete is enabled.

## Commands

All available `/` commands come from a single-source `CommandCatalog`, dynamically trimmed to installed integrations and channel capabilities, and synced into Telegram's `/` menu. A channel abstraction layer sits underneath to support future entries such as Feishu/Lark.

| Group | You send | It does | Saved to daily note |
|---|---|---|---|
| **Now & Capture** | Text, photo, link or voice message | Captures to today's daily note using the message sent timestamp | Yes |
| **Now & Capture** | `/now` | Today's spiral schedule, capacity, active Pomodoro, spiral image & live agents (footer tip placed at the bottom) | No |
| **Now & Capture** | `/wait` | Agents waiting on you (duplicate parallel titles collapsed as `×N`), spiral overflow & fresh pending snapshot (bound DM) | No |
| **Now & Capture** | `/todo <text>` | Adds `- [ ] <text>` to today's note (empty args show usage without writing) | Yes |
| **Projects & Memory** | `/brief [project]` | Picker buttons when empty (excluding standalone sessions); otherwise live sessions, handoff, questions & memories (bound DM) | No |
| **Projects & Memory** | `/recall [@project] <query>` | Searches confirmed Agent Deck memories (incl. description, tags, concepts & first 3 body lines), 30-day decisions & snapshots incl. Reed/Nowledge (bound DM) | No |
| **Projects & Memory** | `/assess [URL] [@project] <text>` | Cross-checks claims against project context with bookmark/draft buttons (bound DM) | On confirm |
| **Chat & Review** | `/chat` | Starts chat mode (`/chat voice` for audio replies) with optional Agent Deck & Spiral context | No |
| **Chat & Review** | `/voice` | Enters voice mode (shown only when a voice command is configured and supported) | No |
| **Chat & Review** | `/record` | Exits chat/voice and returns to record mode | No |
| **Chat & Review** | `/summary` | Summarizes today and tomorrow's first step without ending the day | No |
| **Chat & Review** | `/review [project]` | Weekly Spiral trends (active days, completions, time & leverage), active projects, questions, proposed count & candidates | No |
| **Profile & Setup** | `/me` | Unified status card (mode, model, persona, profile, Agent Deck preferences) with 4 quick-action buttons | No |
| **Profile & Setup** | `/help` | Shows grouped commands available on this device and channel | No |

**Quick examples**:
- `/todo Review release checklist 30m`
- `/brief` (pick an active project button)
- `/recall @Atlas launch` (also works globally without `@project`)
- `/review` (weekly schedule and agent effort overview)

Chinese natural phrases (e.g., `对话模式`, `睡了`, `晚安`, `小结`, `等你`, `项目`, `查记忆`, `周复盘`, `模型`, `人设`, `更新画像`, `帮助`) are documented in the [Chinese README](README.zh-CN.md#指令速查).

## Custom commands and templates

Under **Command templates**, preview and opt in to [three ready-made commands](docs/getting-started.en.md#optional-command-templates):

- `decision` (`决策`): logs a choice, rationale and review point tagged `#decision` / `#决策`.
- `catchup` (`切换`): summarizes dated progress, open questions and next steps for a project from your journal.
- `nextstep` (`干嘛`): picks one 10-minute starting action from today's tasks and explains the trade-off.

Only the last two call the model. The command list starts empty; adding checks for trigger collisions across custom commands, chat phrases and catchphrases; removing a command never deletes existing notes.

You can also define your own triggers (words, letters or symbols like `!`, `zz`, `idea`, `/idea`):

| Kind | Behavior | Example |
|---|---|---|
| Built-in alias | Exact trigger executes a built-in action | `zz` ends the day with a summary |
| Save to a note | Appends formatted text after the trigger (empty path uses your usual daily/inbox note) | Trigger `idea`, note `Ideas.md`, format `- {{time}} {{text}}` |
| Ask the model | Answers with your profile note and last week's journal digest without saving | Trigger `recap`, prompt with optional `{{text}}` |

- Letter/CJK triggers take a space or colon before arguments (`idea: text`); symbol-ending triggers can attach directly (`!buy milk`).
- Supported placeholders: `{{text}}`, `{{time}}` (sent time) and `{{date}}`.
- Triggers matching `/[a-z0-9_]{1,32}` also appear in Telegram's `/` menu.
- Custom commands take precedence over built-in phrases in both modes.

## Private tools (opt-in)

[Private tools](docs/private-tools.md#english-snapshot-contract) are **off by default**. To enable them, bind a numeric Telegram user ID in settings (when the allowlist contains exactly one positive numeric ID, a one-click bind button appears beside Bind / Unbind). Only private messages where the allowlisted ID, sender ID and chat ID match are accepted; group messages, forwards, bots, captions and voice transcripts never trigger reserved private commands.

| Command | What it reads and returns |
|---|---|
| `/wait` | Combines Agent Deck waiting/approval/error sessions, Nautilus Spiral overflow/paused tasks, and authorized pending snapshots |
| `/brief [project]` | Lists active project buttons when empty; otherwise returns live sessions, latest handoff checkpoint, recent questions, and matched memories/decisions |
| `/recall [@project] <query>` | Searches confirmed Agent Deck memories, `#decision` / `#决策` lines in the last 30 journal days, and configured authorized snapshots (incl. Reed/Nowledge) |
| `/assess [URL] [@project] <text>` | Cross-checks claims against project memories and journal decisions with inline buttons (**Preview bookmark**, **Trial draft**, **Project draft**, **Dismiss**, **Preview model input**) |

Key guarantees:

- **Authorized JSON v1 snapshots**: configured paths are validated live in settings (missing / expired / invalid / valid count and remaining minutes) without ever displaying snapshot excerpts.
- **Public URL retrieval for URL-only `/assess`** (separate opt-in toggle): fetches only canonical HTTPS X posts (`publish.x.com`) and GitHub repository READMEs (`api.github.com`, falling back once to `raw.githubusercontent.com/<owner>/<repo>/HEAD/README.md` on `403`/`429` rate limits). No browser cookies or credentials are reused; responses cap at 96 KiB and 6.5 s total; endpoints are strictly allowlisted HTTPS on default ports (explicit ports and credentials rejected). DNS lookup permits public IPv4 as well as RFC 2544 TUN Fake-IP proxy addresses (`198.18.0.0/15`, used by Clash/Mihomo/Surge/Sing-box), while still blocking loopback, LAN, link-local, CGNAT and TEST-NET addresses.
- **Protected outputs & explicit consent**: model summaries run only after preview + one-time confirmation, show a protected placeholder while running, disable link previews, and trim outputs over 4000 characters cleanly on line boundaries.

## Tasks, persona, catchphrases and the profile note

- **Tasks**: understands both Markdown checkboxes (`- [ ]`, `- [/]`, `- [x]`) and keywords (`- TODO`, `- DOING`, `- DONE`). `/todo` writes `- [ ]` (empty args show usage without writing).
- **Persona**: the default persona is warm, supportive and non-nagging. Turn on **Persona** to follow your own note, or point it at a folder of persona notes and switch via `/me` (or “人设”). Safety rules apply regardless of persona: every character is an adult (18+; notes declaring a minor are blocked automatically and fall back to default), no explicit sexual content, no taking over financial/medical/legal/safety decisions, no manipulative characters. Self-harm resources appear only when you explicitly express self-harm intent in the current chat.
- **Catchphrases**: instant replies without calling a model — **hello** (time-aware greeting with active/completed task counts), **echo** (repeat back with one extra unit), or **reply** (random line from your list). Each entry supports **Then chat** and **Happy** flags.
- **Profile note**: long-term sections at the top are yours (the bot can only propose additions via ✅/❌ buttons in Telegram). The trailing `🔄 Recently` section is updated automatically after chats reaching the minimum character threshold (default 150) and rewritten every Sunday.
- **Day boundary**: Nautilus Spiral's day boundary takes precedence (including queued messages and end-of-day summaries). When Daily Notes or Periodic Notes uses a different path, Telegram Companion uses the path shown in settings; with only Spiral enabled, it reuses existing journals without inventing missing paths.

## Memory

Four layers keep context sharp while keeping your daily notes read-only for the companion:

| Layer | Stored in | Written when | Retention |
|---|---|---|---|
| Long-term profile | Top sections of your profile note | Only you (or after you tap ✅ on a suggestion) | Until you edit it |
| Recently | `🔄 Recently` section at the end of the profile note | After qualifying chats (≥ 150 chars by default) and Sunday rewrite | Rewritten weekly |
| This week's chats | Plugin `runtime-state.json` (never your notes) | Every message in chat mode | Cleared after Sunday refresh |
| Current conversation | Memory only | Up to the last 16 messages (~8 exchanges) | Cleared when leaving chat or switching persona |

It also tracks its own replies from the last 24 hours (up to 30) solely to avoid repeating itself; switching persona clears them. `/me` and settings show the latest full refresh status, and if delivery failed after saving you can tap **Resend this result** without re-running the model.

### What goes into each reply

1. **Full profile note** (long-term sections + `🔄 Recently`).
2. **Last 7 days of daily notes**: today up to 120 lines, previous 2 days up to 50 lines each, earlier 4 days up to 30 lines each — task lines and top-level entries only (skips YAML frontmatter, fenced code, images, non-task indented children and text beyond 140 chars; unclosed YAML excludes that note).
3. **Feeling lines from the last 30 days**: up to 12 short lines (≤ 60 chars) matched by mood keywords.
4. **Sleep/schedule/reminder facts** when Nautilus Spiral or Nautilus Notify is installed.
5. **Current conversation** plus recent 24-hour bot replies not already in view.

### What it does not remember

- Chat transcripts do not outlive the Sunday refresh.
- It does not search the entire vault (beyond explicit `/recall` queries in private tools).
- Small talk, pure mood lines and other people's quotes are never promoted into profile facts.
- Outdated lines in your hand-written long-term profile must be edited by you.

## Model backends

| Backend | Requirements | Best for |
|---|---|---|
| Claude Code CLI | [Claude Code](https://claude.com/claude-code) installed and logged in locally | Existing Claude subscriptions |
| Anthropic API | API key + model name | Pay-as-you-go Claude access |
| OpenAI-compatible endpoint | Base URL + key + model name (DeepSeek, OpenAI, OpenRouter, local Ollama, etc.) | Fast low-cost APIs or 100% local models |

Fill in any combination and switch anytime from settings or `/me` in Telegram (or say “模型”).

- **DeepSeek quick tip**: choose **OpenAI-compatible endpoint**, select DeepSeek as the base URL (`https://api.deepseek.com`), paste your key, and enter a model name (for everyday mobile chat, `deepseek-chat` responds in ~0.5 s; reasoning models like `deepseek-v4-pro` take noticeably longer on open-ended prompts).
- **Fallback backend**: optionally pick a second backend to retry once when the primary fails (quota, timeout, expired login). The reply notes which model answered and why, then routes straight to fallback for 10 minutes before retrying the primary.
- **Diagnostics & safety**: desktop test failures report actionable reasons (missing CLI, 401/403 auth, 404 endpoint/model, 429 quota, timeout, network, empty output). Telegram error messages never leak raw exceptions, HTTP bodies or CLI stdout/stderr.

## Voice: TTS replies and optional STT transcription

### Voice replies (TTS)

Bring your own local or cloud TTS command — off by default:

1. Under **Voice replies**, set **Voice command** with `{out}` pointing to the output OGG Opus file. Reply text arrives on stdin (or wherever you place `{text}`).
2. Choose **🔊 Button** (generates audio only when you tap **🔊 Read it to me**) or **Every reply** (sends audio after every chat reply).

HTML, links, emoji and list markers are stripped before synthesis, and one synthesis runs at a time while Telegram shows *recording voice*.

**Voice mode (`/voice`)**: every reply arrives as a voice message with a **📝 Show text** toggle button; if synthesis fails, text is sent instead. Send `/chat` for text mode or `/record` to exit.

### Voice input transcription (STT, optional, desktop only)

Under **How messages are saved**, fill in **Voice transcription command (STT)** with a local command containing `{in}` in its arguments (for example `whisper-cli -f {in} -nt`) that writes plain text to stdout.

- Works even when the companion is disabled (runs directly without a shell, 120 s timeout, temp audio cleaned immediately and on exit).
- Handles Telegram `voice` messages only (`audio` files and channel posts remain attachments).
- In record mode, saves transcript + audio embed (if downloads are enabled); in chat or `/voice` mode, feeds the transcript straight into conversation (falling back to saving the audio on failure).
- Transcribed text never triggers reserved private commands (`/recall`, `/assess`, etc.). Leave blank to keep attachment-only behavior.

### Example: voices from BreezeBlue

[BreezeBlue](https://breezeblue.ai) offers cloud TTS with voice design/cloning and a daily free credit tier. Install and sign in via its CLI (Windows instructions: [docs.breezeblue.ai/cli](https://docs.breezeblue.ai/cli)):

```bash
curl -fsSL https://breezeblue.ai/cli/install.sh | sh
breeze login
```

Create or clone a voice to obtain its `voc_` id (check `breeze voice list`), then set **Voice command** (replace `voc_xxx` and `en`):

```text
breeze tts --stdin --voice voc_xxx --language en --no-stream --format opus --file {out} --agent
```

If `breeze` is not on Obsidian's `PATH`, use its full executable path. Test once in a terminal first with `--file test.ogg`. When using BreezeBlue, text to be read is sent to `api.breeze.blue`.

## Works with Agent Deck, Nautilus Spiral and Nautilus Notify

The plugin works standalone. Co-installed plugins automatically unlock extra capabilities:

- **Agent Deck**: enable the direct read-only link under **Settings → Context sources** (off by default). Private notes, excluded folders and `proposed` items are strictly filtered out. Once enabled, it powers `/now`, `/wait`, `/brief` project buttons, `/recall` confirmed memories, `/review` project effort & proposed count, `/me` preferences, and optional lightweight context in `/chat` and `/summary`.
- **[Nautilus Spiral](https://github.com/MatsuriMW/nautilus-spiral)**: unlocks `?` / `/now` schedules & capacity, weekly `/review` trends, spoken day markers (`起了` / `睡了`), break toggles (`去吃饭了`, `去锻炼了`, `午睡` and return phrases), and `done <task> 2h` / `doing <task>` inline updates (also requires `done-to-top`).
- **[nautilus-notify](https://github.com/MatsuriMW/Obsidian-Plugins/tree/main/nautilus-notify)**: adds quick action buttons on `/now`, `/wait` and `/review`, natural phrases (`今天练什么`, `拖延`, `闪卡`, `周洞察`), and scheduled pushes through the same bot.

Without those plugins, the extra phrases behave like ordinary messages.

## Security, privacy and network

- **Allowlist & delivery target**: only allowlist accounts you trust. All allowlisted members share one journal, conversation and profile. Scheduled pushes go to the first authorized private chat until cleared; to change recipients, clear the allowlist and pair again.
- **Files to exclude from public sync**: API keys and token live in plugin `data.json`; chat transcripts and refresh state live in `runtime-state.json`. Exclude both files if your vault is synced publicly.
- **Network endpoints**:
  - `api.telegram.org` — receives updates, sends replies, downloads attachments.
  - Your selected model backend (and optional fallback): `api.anthropic.com`, your OpenAI-compatible base URL (nothing leaves your machine with local Ollama), or Claude Code CLI's own login.
  - Only when public URL reading is enabled and `/assess` receives a URL without body text: `publish.x.com` and `api.github.com` (with a single fallback to `raw.githubusercontent.com` on GitHub `403`/`429` rate limits), without ambient cookies or credentials.
  - Private tool model summaries send only the previewed excerpt after explicit confirmation. No analytics or telemetry.
- **Local programs & files outside the vault**: only the configured Claude CLI, TTS command or STT command is spawned directly (no shell). Temporary audio files live in the OS temp folder and are removed immediately after use and on exit.

## Requirements

- A Telegram bot from `@BotFather` (free).
- Obsidian on desktop (`1.5.11` or newer), kept open while the bot runs.
- Daily notes via the **Daily notes** core plugin or **Periodic Notes**.
- A model backend for companion features (optional if used purely as an inbox).

This plugin is not therapy and does not replace real people in your life.

## Feedback and updates

Follow [@Matsurimywaifu](https://x.com/Matsurimywaifu) on X/Twitter for updates and feedback.

## Credits and license

Based on [Telegram Inbox](https://github.com/icealtria/obsidian-telegram-inbox) by [icealtria](https://github.com/icealtria), retaining the original inbox, media download and template foundations while adding dual modes, companion chat, personas, catchphrases, profile notes, switchable backends, voice I/O and opt-in private tools. Released under [GPL-3.0](LICENSE).
