---
name: threejs-conventions
description: three.js r187 + Rapier + Vite + TypeScript conventions for this project (sim/view split, fixed timestep, seeded RNG, assets and loaders, disposal, mobile performance budgets). Use when writing or reviewing game code under src/.
---
<!-- weld:generated: a copy of .claude/skills/threejs-conventions/ for harnesses that read .agents/skills. Do not edit; change the source and run `weld agents pack sync`. -->

# three.js conventions

## Structure
- **Sim vs view.** Rules, state and physics live in sims (`src/game/sim.ts`, one per feature
  under `src/game/<feature>/`): plain TypeScript plus Rapier, no `three` imports, so Vitest runs
  them in Node. The view (`src/game/view.ts`) builds three.js objects and copies sim state into
  them each frame; it never changes the sim.
- **Fixed timestep.** Gameplay advances only in `FixedStepLoop` ticks (1/60 s). Never scale
  movement by the frame's delta in sim code. Rendering interpolates if it needs to.
- **Seeded randomness.** Take an `Rng` (src/core/rng.ts) from the sim; `Math.random()` is a lint
  error. Same seed + same inputs = same game, which `goTo` and smoke runs rely on.
- Name every object you add (`mesh.name = 'door_left'`) and tag it in `userData` (`kind`): the
  agent bridge's scene dump is how agents and tests find it.

## three.js r187 specifics
- Imports: `import * as THREE from 'three'`; add-ons from `three/addons/...` (with `.js`).
- Color management is on by default: `renderer.outputColorSpace = THREE.SRGBColorSpace`;
  color textures need `texture.colorSpace = THREE.SRGBColorSpace` (glTF loaders set it).
- Lights use physical units (`intensity` in candela / lux-ish); tune with tone mapping on.
- `renderer.setAnimationLoop` drives frames (also for WebXR); don't add a second rAF loop.
- The WebGL renderer is the default. The WebGPU renderer (`three/webgpu`) is a separate decision.

## Assets
- Add files under `public/assets/`, run `pnpm manifest`, load by key:
  `loadModel(loaders, 'models/crate.glb')`. A missing file is then a type error.
- One `createLoaders(renderer)` for the whole game (decoders spin up workers).
- Models: `.glb`, geometry compressed with Meshopt (preferred) or Draco. Textures: `.ktx2`
  (UASTC for normals, ETC1S for color) so GPUs keep them compressed: a 2048² PNG is 16 MB of
  GPU memory, the KTX2 about 4 MB. Max 2048² on mobile. Weld's import makes both with glTF
  Transform; `[assets] web_optimizer = "blender"` in `.weld/project.toml` uses Blender 5.3+'s
  own exporter instead (faster, no `ktx` needed, but bigger geometry and KTX2 without mipmaps).
- Audio: `.ogg` and `.m4a` per sound (Safari/iOS); start audio from a user gesture.

## Memory
- Rapier objects live in wasm memory: `world.free()` when a sim is replaced (`Sim.dispose`).
- three.js GPU resources are not garbage collected: `geometry.dispose()`, `material.dispose()`,
  `texture.dispose()` when removing content for good. Share geometry and materials between
  meshes instead of cloning.
- Watch `renderer.info.memory` (or `window.__weld.rendererInfo()`) for leaks across levels.

## Mobile performance (budgets in .weld/budgets.json)
- Draw calls are the first limit (mobile budget 150): merge static meshes, use `InstancedMesh`
  for repeats, share materials.
- Pixel ratio is capped at 2 (`MAX_PIXEL_RATIO` in main.ts); fill rate is the second limit, so
  avoid full-screen transparent layers and heavy post-processing.
- One shadow-casting light, small shadow maps (1024²), `castShadow` only where it shows.
- Avoid per-frame allocation in hot paths (reuse `Vector3`s); GC pauses show up as p99 spikes.
- Touch: `touch-action: none` is set on the page; handle `pointer*` events (mouse and touch).

## Tests
- Vitest, Node environment, `*.test.ts` next to the code. Call `await initPhysics()` in
  `beforeAll` before creating a `Sim`. Assert on sim state, not pixels.
- `scripts/t1.sh` must pass before merging; it also checks the manifest and budgets.
