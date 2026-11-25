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

## stdlib

- The six packages above and the `@stdlib/*` packages they depend on (165 packages in `pnpm-lock.yaml`, all Apache-2.0, none with a native add-on: every one has `"gypfile": false` and the entry used is `lib/index.js`, plain JavaScript).
- Copyright (c) 2016-2026 The Stdlib Authors. https://github.com/stdlib-js/stdlib
- The maths itself is a port of FreeBSD's `msun` library: Copyright (C) 1993 by Sun Microsystems, Inc. All rights reserved. Developed at SunPro, a Sun Microsystems, Inc. business. Permission to use, copy, modify, and distribute this software is freely granted, provided that this notice is preserved. `pow` also carries Copyright (C) 2004 by Sun Microsystems, Inc.
- Why it is here: every engine gives these functions the same bits, which the engine's own `Math.sin` and its relatives do not (`docs/decisions.md` 2026-11-25). Do not replace one with `Math.*` or with code of our own.
- Not done yet: the Apache-2.0 licence text and stdlib's notice are not shown in the game or shipped beside the bundle (the build strips comments). That belongs with the credits of plan step M19.

The licence column for the first three rows is from each package's `package.json` at the pinned version.
