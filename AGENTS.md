# Sheep: agent guide

A three.js web game (WebGL, Vite + TypeScript, Rapier physics) for desktop **and** mobile browsers. Read `docs/gdd.md` (what we're building), `docs/style-guide.md` if present (how it should look) and `docs/decisions.md` (what's settled). `docs/vision/` holds the art and audio direction.

This file is the agent guide for every harness (Claude Code, Codex CLI, Grok Build). Claude Code reads it through `CLAUDE.md`, which only imports it (`@AGENTS.md`): edit this file, not that one. Skills live in `.claude/skills/` (`threejs-conventions`, `sheep-project`, `sheep`, `publish-prototype`, `publish-reddit`, `publish-everywhere`). `.agents/skills/` is a hand-kept copy of `threejs-conventions` and `sheep-project` for harnesses that read it there: change both together.

## Layout
- `src/main.ts`: entry: renderer, game, frame loop. `src/core/`: fixed-step loop and seeded RNG.
- `src/game/`: the game. `sim/` (the sheepdog sim ported from web/sheep/lib/: flock, dog, scoring, courses, bulls, the assault, the demo handler; no rendering), `modes.ts` (the two main games, pasture | competition, and the rest: assault | jerky (Sheep Jerky) | standoff (Standoff City, all rams) | golden | lamb | black | bell | yearling, a flock of one special kind each), `session.ts` (params + sim + fixed-step loop + demo / assault ticks, DOM-free; it records the run's inputs), `runlog.ts` (the run-log format, `SIM_VERSION` and `replayRun`: bump `SIM_VERSION` when a change makes a recorded run play out differently, its test says how), `view.ts` + `view/` (three.js scene that mirrors the sim with the models in `public/assets/`), `game.ts` (session + view), `audio/` (Jason's prototype sound rules, ported: spoken commands, bleats, chewing, panting; prototype files served at `audio-proto/` for any key `public/audio/` has no file for). Tests next to the code (`*.test.ts`).
- `src/ui/`: the page around the canvas (ported from web/sheep/3d*.html and lib/sheep-*-ui.js): `app.ts` (pad, keys, drawer, cameras, start menu), `controls.ts` (the two command pads, arcade and shepherd, and what the controls popup says about each button), `pad.ts` (lays the pad out, the controls popup), `preview.ts` (the popup's animations: a small real sim on a 2D canvas), `sheep-card.ts` (paused: click a sheep or the dog for a card of its attributes), `score.ts` + `records.ts` (HUD, pops, banners, end card, localStorage records), `settings.ts` (the gear's popup and the speaker button: volumes and mute, pad and its side, graphics quality, phone full screen and vibration; kept in localStorage), `pad.ts`, `demo.ts`, `game.css`.
- `src/assets/`: `manifest.ts` (GENERATED from `public/assets/` by `pnpm manifest`) and `loaders.ts` (glTF with Draco/Meshopt geometry and KTX2 textures).
- `src/audio-engine/`: the audio runtime (Web Audio). `src/game/sound.ts` loads it; play sounds by slot key (`sound()?.play('Door.Slam')`, `playAt`, `say`/`bark` for dialogue, `onSubtitle`). `public/audio/game-audio.json` is the sound list and gain table, edited by hand; a key with no sound yet is silent, never an error.
- `reddit/`: the Reddit version. `reddit/app/` is the Devvit Web app (its own npm package and lockfile, not part of the pnpm install): a splash post, a page that hands the web view to the game, and a probe page. It ships the same `dist/` as the web: `pnpm reddit:copy` builds the game and copies it into `reddit/app/public/game/` (generated, not committed). Its server (`reddit/app/src/server/`) is built from the game's own `src/game/runlog.ts`, through `core/sim.ts`, so a change to the sim can break it: `pnpm reddit:check` runs the app's type check, lint, build and a replay of the two recorded runs (`pnpm check` does not look at `reddit/app`). `reddit/docs/` holds the plan, the contest and what was measured on a phone. To publish, use the `publish-reddit` skill.
- `public/assets/`: game assets (Git LFS for binaries). `public/decoders/` is generated.
- `Art/`, `Audio/`, `assets.toml`: the source versions and records of the assets (not loaded by the game).
- `scripts/`: `gen-manifest.mjs`, `gltf-check.mjs` (validate + stats of a .glb).

## URL knobs
- `?mode=pasture|competition|assault|jerky|standoff|golden|lamb|black|bell|yearling` skips the start menu, `?seed=N` pins the course, `?cam=orbit|top|handler|dog` picks the starting camera.
- `?dev-mode=1` shows the settings and capture buttons and lets D open the settings drawer. Players don't see them without it.
- `?platform=reddit` lays the page out as Reddit's app shows it (the upright page, `src/ui/platform.ts`); `?platform=web` turns that off. A phone held upright gets the upright page too. On Reddit only Pasture and Competition exist (`REDDIT_MODES` in `src/game/modes.ts`): the start menu shows those two and `?mode=` ignores the rest.

## Rules
- Determinism: simulation code advances only in fixed ticks (`FixedStepLoop`) and takes randomness only from `Rng` (src/core/rng.ts). `Math.random()` is a lint error.
- Gameplay logic goes in the sim (testable in Node); the view only reads it.
- Size everything for mid-range phones: draw calls, triangles, textures, bundle size.
- Assets: add files under `public/assets/`, run `pnpm manifest`, load them by `AssetKey`. A folder's `.game.json` sidecar records where its files came from; the manifest's `provenance` says when an AI model made an asset. Show that in credits; never present AI-made art as hand-made. Big textures are `.ktx2`, models `.glb` (Meshopt or Draco).
- Audio: each sound is an Opus `.webm` plus an AAC `.m4a` under `public/audio/<Slot>/`, listed in `game-audio.json`. Levels come from that file's `gain_db` (target -24 LUFS for beds), not from the files. Record the source and licence of any sound you add.
- Gaussian splats (`.spz` preferred, `.ply`) load with `loadSplat(key)` from `src/assets/splats.ts` (Spark, pinned; imported on first use). Splats have no collision: give each one a hidden proxy mesh in the physics world.
- Pinned versions: `package.json` uses exact versions and `pnpm-lock.yaml` is committed. Upgrade three.js deliberately (its revision changes APIs): bump `three` and `@types/three` together, run `pnpm check`, record it in `docs/decisions.md`.
- Logging: `[channel]` prefixed lines (`console.info('[scene] loaded: cellar')`); never log secrets or player data.
- Credentials (itch.io, Cloudflare, GitHub) stay on the machine of the person they belong to: never in the repo, `.env` files or logs.

## Verify your own changes
1. While iterating: `pnpm test` (Vitest, Node), `pnpm typecheck`, `pnpm lint`. Seconds.
2. **The gate: `pnpm check`**. Node only, no browser: manifest check, `tsc --noEmit`, eslint, Vitest, production build.
3. In a browser: `pnpm dev` and open the printed URL. The dev server puts the sound's played log and state on `window.__sheepSound` (`played()`, `state()`, `sim()`), and the run's record on `window.__sheepRun` (`log()`, `verify()`: replays the run so far in the page and prints both scores).
