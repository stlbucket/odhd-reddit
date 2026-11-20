---
name: weld-game-debug
description: How to inspect and verify the running Sheep web game without a human - the window.__weld bridge (scene graph, renderer info, camera, state, seeded goTo), ?smoke=1 performance runs and budgets, called through a browser MCP evaluate tool. Use when debugging gameplay or rendering, or proving a change works in a browser.
---
<!-- weld:generated: a copy of .claude/skills/weld-game-debug/ for harnesses that read .agents/skills. Do not edit; change the source and run `weld agents pack sync`. -->

# Weld game debug API (web)

`window.__weld` exists in the dev server (`pnpm dev`) and smoke builds (`pnpm build:smoke`),
never in a production build (`pnpm build`; T1 checks it is compiled out).

## Calling it
Open the game with your harness's browser MCP server and run JavaScript in the page:
- Chrome DevTools MCP: `navigate_page` to the URL, then `evaluate_script` with a function,
  e.g. `async () => { await window.__weld.ready; return window.__weld.state(); }`.
- Playwright MCP: `browser_navigate`, then `browser_evaluate` with the same function.
Results are plain JSON. Promises are awaited by both tools.

## API
| Call | Returns |
|---|---|
| `await window.__weld.ready` | resolves after the first rendered frame (also `<html data-weld-first-frame="1">`) |
| `window.__weld.firstFrameAt` | ms from navigation to the first frame |
| `window.__weld.scene({ maxDepth, maxNodes, root })` | scene graph: `{name, type, visible, position, rotation, scale, userData, mesh: {geometry, vertices, material, castShadow, instances}, children, truncated}` |
| `window.__weld.rendererInfo()` | `{renderer, vendor, webgl, pixelRatio, size, render: {calls, triangles, ...}, memory: {geometries, textures}, programs}` |
| `window.__weld.camera()` | `{name, type, position, quaternion, rotation, direction, fov, aspect, near, far}` |
| `window.__weld.state()` | `{seed, tick, bodies: [{name, position, rotation, size, sleeping}]}` |
| `await window.__weld.goTo({ seed, tick, camera: { position, lookAt } })` | restarts from `seed`, runs exactly `tick` fixed ticks, places the camera, renders, **pauses** real-time stepping; returns `{seed, tick}` |
| `window.__weld.resume()` | resumes real-time stepping after `goTo` |
| `await window.__weld.previewAsset({ url, position, camera, isolate })` | loads a `.glb` (e.g. `assets/<Slot>/SM_<Slot>.glb`) into the scene with the game's lights, resting on the floor at `position` (default the origin), frames it from the game camera's angle, hides other meshes except shadow-only scenery like the ground (`isolate: false` keeps them), renders and **pauses**; returns `{ok, size, triangles, meshes, camera}` |
| `window.__weld.clearPreview()` | removes the previewed model and shows what it hid |
| `window.__weld.errors` | console errors, uncaught exceptions, unhandled rejections since load |
| `window.__weld.smokeResult` | the smoke stats (below), once a `?smoke=1` run finished |

Same seed + same tick = same state on every machine: reproduce a bug with
`goTo({ seed: 7, tick: 240 })`, then compare `state()` or a screenshot.

## Smoke runs (performance)
`/?smoke=1&frames=300[&warmup=10][&seed=1]` restarts from the seed and advances exactly one tick
per animation frame. When done it sets `window.__weld.smokeResult`, logs one
`WELD_SMOKE_JSON {...}` console line and sets `<html data-weld-smoke="pass|fail">`:
`{ok, seed, frames, warmup, ticks, stateHash, durationMs, frameMs: {p50, p90, p95, p99, ...},
cpuMs: {...}, drawCalls: {max, last}, triangles: {max, last}, memory: {geometries, textures,
jsHeapUsedMB}, renderer: {renderer, vendor, webgl}, pixelRatio, size, userAgent, firstFrameMs,
errors}`. `ok` is false when anything was logged to `console.error`.

Use a smoke build for numbers (`pnpm build:smoke && pnpm preview:smoke`); the dev server is
unminified. `stateHash` must not change between runs of the same seed and frames: if it does,
something non-deterministic crept in (`Math.random`, wall-clock time, frame-delta movement).

Check a result against the budgets: save the JSON to a file, then
`node scripts/budgets.mjs --smoke result.json --profile mobile` (and `--profile desktop`).
Software renderers (SwiftShader, "llvmpipe" in `renderer.renderer`) are not representative.

## The asset judge's in-game shot
Weld's asset pipeline takes the judge's in-game shot of a web asset through this bridge: it builds
the smoke build, serves it, opens it headless, runs `goTo({ seed, tick: 0 })` with `[smoke] seed`,
then `previewAsset({ url })` on the imported GLB, and saves a screenshot as
`engine/game_shot.png` of the run (and as the `weld assets make` engine gate's evidence). Keep
`previewAsset` working when you change the scene, camera or lighting: change how it frames the
model if your game's view needs it, but keep its name and result. A game without it gets no
in-game shot (the judge then sees only the contact sheet).

## Add your own debug hook
Expose read-only state through `state()` (src/weld/bridge.ts) or a new method on the bridge.
Keep bridge code in `src/weld/`, imported only behind `__WELD_BRIDGE__`, so it never ships.
