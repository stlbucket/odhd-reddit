---
name: sheep-project
description: Layout, build, test and verification workflow for the Sheep three.js web game. Use when starting any task in this repo, adding a gameplay system or asset, or checking your own changes.
---

# Sheep project knowledge

## Where things go
| What | Where |
|---|---|
| Gameplay system `Foo` | `src/game/foo/` (sim + view parts, `foo.test.ts`) |
| Loop, RNG | `src/core/` |
| Audio runtime | `src/audio-engine/` (plays `public/audio/game-audio.json`) |
| Assets | `public/assets/<dir>/` + `pnpm manifest` |
| Design | `docs/gdd.md`; decisions in `docs/decisions.md` |

## Build and verify
1. `pnpm test` / `pnpm typecheck` / `pnpm lint` while iterating.
2. `pnpm check`: the gate (manifest, types, lint, tests, production build). No browser.
3. `pnpm dev` + a browser to see it run. `?dev-mode=1` shows the settings and capture buttons;
   `?seed=N` replays a course; `window.__sheepSound.played()` is the sound log (dev server only).

A feature is done when its sim has Vitest tests and `pnpm check` passes.
