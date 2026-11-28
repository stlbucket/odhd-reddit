# Third-party code in the game

Code that is not ours and ships inside the game's bundle and the Reddit server's bundle. Assets (models, sounds) are recorded elsewhere: `assets.toml`, each asset folder's `.game.json`, and `public/audio/game-audio.json`.

| Package | Version | Licence | What it is used for | Where |
|---|---|---|---|---|
| three | 0.187.0 | MIT | Rendering | `src/game/view/`, `src/main.ts` |
| @dimforge/rapier3d-compat | 0.21.0 | Apache-2.0 | Physics (a pinned dependency) | — |
| @sparkjsdev/spark | 2.4.0 | MIT | Gaussian splats, loaded on first use | `src/assets/splats.ts` |
| @stdlib/math-base-special-sin | 0.3.1 | Apache-2.0 | `DMath.sin` | `src/core/dmath.ts` |
| @stdlib/math-base-special-cos | 0.3.1 | Apache-2.0 | `DMath.cos` | `src/core/dmath.ts` |
| @stdlib/math-base-special-asin | 0.2.4 | Apache-2.0 | `DMath.asin` | `src/core/dmath.ts` |
| @stdlib/math-base-special-atan2 | 0.3.1 | Apache-2.0 | `DMath.atan2` | `src/core/dmath.ts` |
| @stdlib/math-base-special-pow | 0.3.1 | Apache-2.0 | `DMath.pow` | `src/core/dmath.ts` |
| @stdlib/math-base-special-ln | 0.2.5 | Apache-2.0 | `DMath.log` | `src/core/dmath.ts` |
| Draco decoder (Google) | as in three 0.187.0 (`examples/jsm/libs/draco/gltf`) | Apache-2.0 | Unpacking Draco geometry | `public/decoders/draco/` (generated) |
| Basis Universal transcoder (Binomial LLC) | as in three 0.187.0 (`examples/jsm/libs/basis`) | Apache-2.0 | Unpacking KTX2 textures | `public/decoders/basis/` (generated) |
| meshoptimizer decoder (Arseny Kapoulkine) | as in three 0.187.0 (`examples/jsm/libs/meshopt_decoder.module.js`) | MIT | Unpacking Meshopt geometry | `src/assets/loaders.ts` |

## stdlib

- The six packages above and the `@stdlib/*` packages they depend on (165 packages in `pnpm-lock.yaml`, all Apache-2.0, none with a native add-on: every one has `"gypfile": false` and the entry used is `lib/index.js`, plain JavaScript).
- Copyright (c) 2016-2026 The Stdlib Authors. https://github.com/stdlib-js/stdlib
- The maths itself is a port of FreeBSD's `msun` library: Copyright (C) 1993 by Sun Microsystems, Inc. All rights reserved. Developed at SunPro, a Sun Microsystems, Inc. business. Permission to use, copy, modify, and distribute this software is freely granted, provided that this notice is preserved. `pow` also carries Copyright (C) 2004 by Sun Microsystems, Inc.
- Why it is here: every engine gives these functions the same bits, which the engine's own `Math.sin` and its relatives do not (`docs/decisions.md` 2026-11-25). Do not replace one with `Math.*` or with code of our own.
- The Apache-2.0 licence text and stdlib's notice ship beside the bundle since plan step M19 (2026-11-28): `THIRD-PARTY-NOTICES.txt`, written by the build from the packages' own licence files (`vite.config.ts` `noticesText`), and linked from the credits tab of the library popup.

The licence column for the first three rows is from each package's `package.json` at the pinned version.

The list the game shows and the notices file is built from is `LIBRARIES` in `src/ui/credits.ts`; its test fails when `package.json` gains a dependency that is not in it.

## The Reddit app (`reddit/app`)

These ship in the Devvit app, not in the game's bundle. The server's code runs on Reddit and is not handed to players.

| Package | Version | Licence | Where |
|---|---|---|---|
| hono | 4.13.17 | MIT | the server |
| @hono/node-server | 2.1.6 | MIT | the server |
| devvit, @devvit/web, @devvit/start | 0.15.4 | BSD-3-Clause | the server, and Devvit's client in the host script and the splash |
| three | 0.187.0 | MIT | as above |

Versions are from `reddit/app/package.json`; the licences are as `docs/asset-sources.md` recorded them on 2026-11-27.
