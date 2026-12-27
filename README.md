# Telegram Companion

[中文说明](README.zh-CN.md) · [Getting started guide](docs/getting-started.en.md) · [Private tools guide](docs/private-tools.md#english-snapshot-contract)

**Contents**

- [What it does](#what-it-does) · [Screenshots](#screenshots) · [Installation and quick start](#installation-and-quick-start)
- [Two modes](#two-modes) · [Commands](#commands) · [Custom commands and templates](#custom-commands-and-templates) · [Private tools (opt-in)](#private-tools-opt-in)
- [Companion, persona and memory](#companion-persona-and-memory) · [Model backends](#model-backends) · [Voice replies and transcription (optional)](#voice-replies-and-transcription-optional)
- [Works with other plugins](#works-with-other-plugins) · [Privacy, requirements and credits](#privacy-requirements-and-credits)

Telegram Companion is a private desktop Telegram bot for Obsidian, built on [Telegram Inbox](https://github.com/icealtria/obsidian-telegram-inbox).

It does two things: messages you send are saved directly to today's daily note, and when you switch to chat, it answers using your profile note and the last 7 days of daily notes. You choose the model behind it: Claude Code, the Anthropic API, or any OpenAI-compatible service such as DeepSeek, OpenAI, OpenRouter, or a local Ollama.

The interface and built-in messages follow Obsidian's language (Chinese or English). Model reply language is set separately. Current release: **`1.6.0`** (requires desktop Obsidian **`1.5.11`** or later).

## What it does

| Situation | What happens |
|---|---|
| Only your phone is handy | Send text, photos, links or voice notes straight to today's daily note |
| You want to chat without re-explaining your week | Reads your profile note and recent 7 days of daily notes before replying |
| AI chats repeat the same points | Remembers recent replies so it avoids repeating itself |
| You want a natural tone | Warm default persona, plus note-based personas and custom catchphrases |
| New facts get forgotten between chats | Updates the *Recently* section of your profile note automatically; long-term edits require your ✅ approval |
| You want a bedtime wrap-up | Send "睡了" or `/summary` for today's recap and tomorrow's first step |
| You want flexible model choice | Switch between Claude Code, Anthropic API and OpenAI-compatible endpoints, with an optional fallback |
| You prefer voice on mobile | Optional voice replies, `/voice` mode and speech-to-text input |
| You want to recall decisions or project status | Opt-in [private tools](#private-tools-opt-in) bound to your numeric Telegram ID |

## Screenshots

<p>
  <img src="docs/images/telegram-chat.en.jpg" width="340" alt="Chat mode: replying from that day's daily note">
  <img src="docs/images/spiral-schedule.en.jpg" width="340" alt="Scheduled push: today's spiral schedule and next steps">
</p>

**Left: chat mode.** The prompt was "Praise me! Look how much I got done today, and I sprained my ankle." Every item comes from that day's daily note. When corrected on the order of events, it adjusts immediately and checks on the injury.

**Right: used with [Nautilus Spiral](https://github.com/MatsuriMW/nautilus-spiral).** Sends today's schedule overview and remaining capacity on a schedule.

## Installation and quick start

Desktop only. Keep Obsidian open on your computer while using the bot; messages sent while your computer sleeps arrive when it wakes.

**Install**

- **Community plugins**: open **Settings → Community plugins → Browse**, search for **Telegram Companion**, install and enable it.
- **Manual install**: download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/MatsuriMW/telegram-companion/releases/latest) into `<your vault>/.obsidian/plugins/telegram-companion/`, then enable the plugin under **Settings → Community plugins**.

**Quick start**

1. Message `@BotFather` in Telegram, run `/newbot`, and copy the bot token.
2. Open the plugin settings and paste the token into **Bot token**. It connects automatically, and the **Getting started** checklist tracks each step live.
3. Open your bot in Telegram, tap **Start**, and send the 6-digit pairing code shown in the checklist. You can also add usernames (without `@`) or numeric IDs directly.
4. Send any text, photo, link or voice message. It is written into today's daily note using the folder and format from Obsidian's **Daily notes** plugin (or **Periodic Notes**).
5. Pick a backend under **Model** and click the test button to confirm it responds.
6. Send `/chat` to talk, `/record` to return to capture mode, and `/help` to see available commands.

For a full walkthrough, see the [Getting started guide](docs/getting-started.en.md).

## Two modes

- **Record mode (default)**: saves everything you send without calling a model.
- **Chat mode**: replies with context and keeps chat messages out of your daily note.

Ways to start chatting:

- Send `/chat` or a standalone chat phrase (defaults include `chat mode`, `let's talk`, `let's chat`, `I want to ask you`, `can I ask you`), and stay in chat until `/record` or ending the day.
- Start a message with a chat phrase (for example, `I want to ask you: what should I do first tomorrow?`) for an immediate reply.
- Reply directly to one of the bot's messages.
- Send a catchphrase with **Then chat** enabled.

Standalone mood lines ("so tired", "nailed it") stay in record mode unless you are already chatting. Auto-started chats return to record mode after 20 minutes of silence and notify you (configurable).

Everyday safeguards:

- If you send several messages while a reply is still generating, they are combined into one follow-up turn.
- Messages longer than 100 characters during auto-chat are saved to your daily note with a **💬 Actually, chat about this** button so you can talk about them without altering the note.
- If an attachment download fails, the original Telegram message is kept even when auto-delete is turned on.

## Commands

Telegram's `/` menu automatically shows only commands for features you have enabled or linked.

| Group | Command | What it does | Saved to daily note |
|---|---|---|---|
| **Now & Capture** | Text, photo, link or voice message | Saves to today's daily note using the sent timestamp | Yes |
| **Now & Capture** | `/now` | Shows today's schedule, remaining capacity, active Pomodoro and live agents | No |
| **Now & Capture** | `/wait` | Lists agents waiting on you, schedule overflow and pending items (bound DM) | No |
| **Now & Capture** | `/todo <text>` | Adds `- [ ] <text>` to today's note (shows usage if empty) | Yes |
| **Projects & Memory** | `/brief [project]` | Shows project picker buttons when empty, or live sessions, handoff, questions and memories (bound DM) | No |
| **Projects & Memory** | `/recall [@project] <query>` | Searches confirmed memories, 30-day journal decisions and authorized snapshots (bound DM) | No |
| **Projects & Memory** | `/assess [URL] [@project] <text>` | Cross-checks an idea or link against project context, with bookmark and draft buttons (bound DM) | On confirm |
| **Chat & Review** | `/chat` | Starts chat mode (`/chat voice` for voice replies) | No |
| **Chat & Review** | `/voice` | Replies to every message with voice (requires a voice command) | No |
| **Chat & Review** | `/record` | Exits chat or voice mode and returns to record mode | No |
| **Chat & Review** | `/summary` | Summarizes today and tomorrow's first step without ending the day | No |
| **Chat & Review** | `/review [project]` | Shows weekly schedule trends, project effort, recent questions and review candidates | No |
| **Profile & Setup** | `/me` | Shows current mode, model, persona and summary, with quick-action buttons | No |
| **Profile & Setup** | `/help` | Lists available commands grouped by scenario | No |

**Quick examples**

- `/todo Review release checklist 30m`
- `/brief`
- `/recall @Atlas launch` (omit `@project` to search globally)
- `/review`

Chinese natural phrases are listed in the [Chinese README](README.zh-CN.md#指令速查).

## Custom commands and templates

Under **Command templates**, preview and add up to three ready-made commands (see the [Getting started guide](docs/getting-started.en.md#optional-command-templates)):

- `decision` (`决策`): logs a decision, reason and review point tagged `#decision` / `#决策`.
- `catchup` (`切换`): summarizes recent progress, open questions and next steps for a project.
- `nextstep` (`干嘛`): picks one 10-minute starting action from today's tasks and explains the trade-off.

Only the last two call the model. The list starts empty, checks for trigger collisions when adding, and never deletes existing notes when removed.

You can also create your own triggers:

| Kind | Behavior | Example |
|---|---|---|
| Built-in alias | Runs a built-in action on exact match | `zz` triggers bedtime summary |
| Save to a note | Appends text to a specific note (or your default daily note) | Trigger `idea`, note `Ideas.md` |
| Ask the model | Replies using your profile and recent week's notes without saving | Trigger `recap` |

Placeholders `{{text}}`, `{{time}}` and `{{date}}` are supported. Triggers named with lowercase letters, digits or underscores also appear in Telegram's `/` menu.

## Private tools (opt-in)

[Private tools](docs/private-tools.md#english-snapshot-contract) are **off by default**. Enable them by binding a single numeric Telegram user ID in settings (when your allowlist has one numeric ID, a one-click bind button appears). Only direct private text messages from that account trigger them — groups, forwards, captions and voice transcripts never do.

| Command | What it does |
|---|---|
| `/wait` | Combines waiting or approval-blocked agents, schedule overflow/paused tasks and pending snapshots |
| `/brief [project]` | Shows active project buttons when empty, or returns live sessions, latest handoff, questions and memories |
| `/recall [@project] <query>` | Searches confirmed Agent Deck memories, `#decision` / `#决策` entries in the last 30 daily notes and authorized snapshots |
| `/assess [URL] [@project] <text>` | Evaluates text or a link against existing context with buttons for bookmark preview, trial/project drafts, dismiss and model-input preview |

Safety boundaries:

- Optional public URL reading for URL-only `/assess` supports only public X posts and GitHub READMEs, with no browser cookies or logins.
- Model summaries always preview the exact excerpt and require confirmation before sending.
- See the [Private tools guide](docs/private-tools.md#english-snapshot-contract) if you also want to connect local snapshot files.

## Companion, persona and memory

- **Tasks**: understands both checkboxes (`- [ ]`, `- [/]`, `- [x]`) and keywords (`- TODO`, `- DOING`, `- DONE`).
- **Persona**: warm, supportive and non-nagging by default. Turn on **Persona** to follow your own note, or point it at a folder and switch via `/me`. Characters are restricted to adults, with no explicit content and no taking over financial, medical, legal or safety decisions. Self-harm resources appear only when self-harm intent is expressed in the current chat.
- **Catchphrases**: instant replies without calling a model (greetings, echoes or random custom lines), each with an optional **Then chat** toggle.
- **Profile note & memory**:
  - **Long-term profile**: the top sections of your profile note belong to you; the bot only proposes edits with ✅/❌ buttons.
  - **Recently**: updated automatically at the end of the profile note after chats and rewritten every Sunday.
  - **Short-term context**: weekly chat history stays locally in plugin state until Sunday's refresh, and recent replies are remembered only to avoid repetition. Your daily notes are never modified by chat.
  - **What replies read**: your profile note, recent 7 days of daily notes, recent feeling lines, and any enabled schedule, reminder or context plugins.
  - **What it skips**: small talk, standalone mood lines and quotes are not saved as long-term facts, and normal chat does not search the whole vault (use `/recall` for history).

## Model backends

| Backend | Requirements | Best for |
|---|---|---|
| Claude Code | [Claude Code](https://claude.com/claude-code) installed and signed in locally | Existing Claude subscriptions |
| Anthropic API | API key + model name | Pay-as-you-go Claude access |
| OpenAI-compatible endpoint | Base URL + key + model name | DeepSeek, OpenAI, OpenRouter, local Ollama, etc. |

Configure any combination and switch anytime from settings or `/me` in Telegram.

- **DeepSeek tip**: choose **OpenAI-compatible endpoint** with DeepSeek as the base URL; `deepseek-chat` works well for fast everyday mobile chat.
- **Fallback**: optionally select a second backend to retry automatically if the primary fails, with a note explaining why.

## Voice replies and transcription (optional)

**Voice replies** (off by default)

Under **Voice replies → Voice command**, enter a local or cloud command that writes OGG Opus audio to `{out}` (use `{text}` if the command expects text as an argument). Choose **🔊 Button** (generates audio only when tapped) or **Every reply**.

In `/voice` mode, every reply is sent as voice with a **📝 Show text** button; if synthesis fails, it falls back to text.

**Voice transcription** (optional, desktop only)

Under **How messages are saved → Voice transcription command (STT)**, enter a local command using `{in}` (for example `whisper-cli -f {in} -nt`). Record mode saves both transcript and audio; chat and `/voice` modes reply directly to what you said. Leave blank to keep audio as an attachment only.

**Example: BreezeBlue**

Install and sign in to [BreezeBlue](https://breezeblue.ai) (Windows guide: [docs.breezeblue.ai/cli](https://docs.breezeblue.ai/cli)):

```bash
curl -fsSL https://breezeblue.ai/cli/install.sh | sh
breeze login
```

Find your `voc_` voice ID via the website or `breeze voice list`, then set **Voice command**:

```text
breeze tts --stdin --voice voc_xxx --language en --no-stream --format opus --file {out} --agent
```

If `breeze` is not found, use its full executable path. When using BreezeBlue, text to be read is sent to BreezeBlue.

## Works with other plugins

Telegram Companion works standalone and unlocks extra features when paired with:

- **Agent Deck**: enable under **Settings → Context sources** (off by default). Read-only, skipping private notes, excluded folders and unreviewed proposals. Powers `/now`, `/wait`, `/brief` project buttons, `/recall` confirmed memories, `/review` project effort, `/me` preferences and optional chat/summary context.
- **[Nautilus Spiral](https://github.com/MatsuriMW/nautilus-spiral)**: unlocks `/now` and `?` schedules, capacity and Pomodoro, weekly `/review` trends, spoken day/break phrases (`起了`, `睡了`, `去吃饭了`, `去锻炼了`, `午睡`, `回来了`), and `done <task> 2h` / `doing <task>` updates (requires `done-to-top`).
- **[nautilus-notify](https://github.com/MatsuriMW/Obsidian-Plugins/tree/main/nautilus-notify)**: adds quick-action buttons on `/now`, `/wait` and `/review`, plus reminder phrases and scheduled pushes through the same bot.

Without these plugins, extra phrases are handled like normal messages.

## Privacy, requirements and credits

**Privacy**

- Allowlist only accounts you trust; all allowlisted accounts share one journal, conversation and profile. Scheduled pushes go to the first paired private chat.
- Exclude `data.json` (contains tokens and API keys) and `runtime-state.json` (recent chats and refresh state) if your vault is synced publicly.
- Connects only to Telegram, your chosen model and voice services, and (when enabled) public X/GitHub links in `/assess`. No analytics or telemetry.

**Requirements**

- A free Telegram bot created with `@BotFather`.
- Desktop Obsidian `1.5.11` or later, kept open while running.
- Obsidian's **Daily notes** plugin or **Periodic Notes**.
- At least one model backend for chat features (not required for capture-only use).

This plugin is not therapy and does not replace real people in your life.

**Feedback and credits**

- Feedback and updates: [@Matsurimywaifu](https://x.com/Matsurimywaifu) on X/Twitter.
- Built on [Telegram Inbox](https://github.com/icealtria/obsidian-telegram-inbox) by [icealtria](https://github.com/icealtria), released under [GPL-3.0](LICENSE).
