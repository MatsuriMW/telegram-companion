# Contributing to Telegram Companion

Thank you for contributing to Telegram Companion. This file is the concise public contract for both human contributors and automated review agents. For runtime details, see [specs/SPEC.md](specs/SPEC.md) and [specs/verification.md](specs/verification.md).

## Architecture Boundaries (10-Layer Strict DAG)

Module layering is mechanically enforced by `test/architecture/module-boundaries.spec.ts` (zero file cycles and zero top-level domain cycles):

- **L0 (`src/localization/`, `src/platform/`)**: language detection, safe Telegram HTML sanitization/splitting, desktop subprocess helpers, public HTTP, and vault file readers.
- **L1 (`src/channels/`, `src/integrations/`, `src/models/`, `src/voice/`)**: channel contracts and read-only external plugin integrations.
- **L2–L4 (`src/journal/` -> `src/recall/`, `src/links/`, `src/commands/` -> `src/chat/`, `src/profile/`)**: `src/recall/` and `src/links/` remain strictly read-only.
- **L5 (`src/settings/`)**: settings model, persistence, and UI sections. **Never import `src/telegram/` or `src/dispatch/`.**
- **L6 (`src/capture/`)**: note template rendering and daily-note write path.
- **L7 (`src/dispatch/`)**: platform-agnostic text routing and response assembly. **Never import `grammy` or `src/telegram/`.**
- **L8–L9 (`src/telegram/` -> `src/plugin/`)**: Telegram transport adapter and plugin lifecycle root.

## Non-Goals & Privacy Boundaries

- **No personal data in source**: Never commit personal habits, personas, tokens, or local home-directory paths (`test/architecture/spec-contract.spec.ts` blocks leaked local paths).
- **Private tools fail closed**: Private commands (`/wait`, `/brief`, `/recall`, `/assess`) stay opt-in and must strictly verify allowlist membership, sender ID, and private chat ID before reading any source.
- **Keep contracts and bilingual docs aligned**: Update `specs/SPEC.md` when changing settings fields, Obsidian commands, or private commands (`spec-contract.spec.ts` checks exact parity), and keep `README.md` and `README.zh-CN.md` synchronized.
- **No unguarded HTML or subprocess leaks**: All Telegram HTML replies go through `send-safe-html.ts` / `telegram-html.ts`; desktop subprocesses must preserve Windows-safe options (`test/architecture/windows-process-options.spec.ts`).

## Ranked Design Tradeoffs

When two valid options conflict, prioritize in this order:

1. **Access control & privacy fail-closed guarantees** over convenience.
2. **Deterministic lifecycle & write safety** (cleanup timers/callbacks on stop/unload, no silent data loss) over feature breadth.
3. **Strict DAG boundaries & contract parity** over quick cross-layer shortcuts.
4. **Timezone & cross-platform correctness** (UTC + `America/Los_Angeles`, LF/CRLF, Windows subprocess flags).
5. **Simplicity & minimal user-facing surface** over speculative configuration.

## North Star Metrics & Verification

Use the verification entry point documented in [.agents/skills/verify/SKILL.md](.agents/skills/verify/SKILL.md):

- `pnpm verify:fast`: diff-routed inner loop during development.
- `pnpm verify:full`: full closure before marking a PR ready (TypeScript, oxlint, Obsidian ESLint, full tests in `UTC` and `America/Los_Angeles`, production build, bundle check, and `scripts/bench-journal.mjs`).
- `test/journal/journal-properties.spec.ts`: deterministic seeded property fuzzing (`FUZZ_SEED`).

## Review Focus

When reviewing pull requests, check especially for:

- Cross-layer imports violating L5/L7 boundaries or introducing module cycles.
- Allowlist, pairing, or private-command authorization edge cases and state rollback on save failure.
- Polling retry/backoff, `409`/`401` termination, timer/listener teardown, and debounce reload races.
- Telegram HTML sanitization/splitting and `reply_markup` placement.
- Spec, bilingual README, or `windows-process-options` drift.
