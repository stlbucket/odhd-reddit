---
name: sheep-project
description: Layout, build, test and verification workflow for the Sheep three.js web game. Use when starting any task in this repo, adding a gameplay system or asset, or checking your own changes.
---
<!-- weld:generated: a copy of .claude/skills/sheep-project/ for harnesses that read .agents/skills. Do not edit; change the source and run `weld agents pack sync`. -->

# Sheep project knowledge

## Where things go
| What | Where | Scope |
|---|---|---|
| Gameplay system `Foo` | `src/game/foo/` (sim + view parts, `foo.test.ts`) | `system:foo` |
| Loop, RNG | `src/core/` | `system:core` |
| Agent bridge, smoke mode | `src/weld/` | `system:weld-debug` |
| Assets | `public/assets/<dir>/` + `pnpm manifest` | `asset:<dir>`, `system:assets` |
| Budgets | `.weld/budgets.json` | `system:config` |
| Design | `docs/gdd.md`; decisions in `docs/decisions.md` | `doc:gdd` |

## Build and verify
1. `pnpm test` / `pnpm typecheck` / `pnpm lint` while iterating.
2. `scripts/t1.sh`: the gate (install from the lockfile, manifest, types, lint, tests, build,
   bridge stripped, bundle budgets). No browser. `--no-install` skips the install.
3. `pnpm dev` + your browser MCP + `window.__weld` (the `weld-game-debug` skill) to see it run.
4. `pnpm build:smoke && pnpm preview:smoke`, `/?smoke=1&frames=300`, then
   `node scripts/budgets.mjs --smoke <file> --profile mobile` for runtime budgets.
5. **Before you merge:** commit, then `weld game t1` (`--json` for structured results).

A feature is done when its sim has Vitest tests, T1 passes, and a seeded `goTo` shows it working.
