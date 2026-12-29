---
name: verify
description: Project verification entry for telegram-companion using scripts/verify-loop.mjs (diff-routed pnpm verify:fast inner loop, full cross-timezone pnpm verify:full closure, and seeded journal fuzzing).
---

# Telegram Companion Verify Skill

Use `scripts/verify-loop.mjs` as the single verification entry point:

```sh
# 1. Inner loop: diff-routed fast verification (types, oxlint, scoped Obsidian ESLint, affected test domains)
pnpm verify:fast

# 2. Closure before PR ready: types, oxlint, full Obsidian ESLint, tests in UTC and America/Los_Angeles, build, bundle check, bench-journal (plus desktop check when available)
pnpm verify:full

# 3. Inspect planned routing without running commands
node scripts/verify-loop.mjs --mode full --dry-run --json

# 4. Deterministic or custom-seed journal property fuzzing
FUZZ_SEED=20261227 pnpm verify:full
```

Every run writes `summary.json` under the system temp directory (`telegram-companion-verify-<stamp>-<pid>/summary.json`, keeping the newest 10 runs) and prints a single `Metrics:` summary line.

## Close-Out Re-Anchor

Before marking a long-session change or PR ready, re-read `CONTRIBUTING.md` (`Architecture Boundaries`, `Non-Goals & Privacy Boundaries`, and `Ranked Design Tradeoffs`) to confirm the diff stays inside layer boundaries, leaks no local paths, and preserves spec/README parity.
