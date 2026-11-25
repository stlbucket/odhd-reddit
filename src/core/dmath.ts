import asin from '@stdlib/math-base-special-asin';
import atan2 from '@stdlib/math-base-special-atan2';
import cos from '@stdlib/math-base-special-cos';
import ln from '@stdlib/math-base-special-ln';
import pow from '@stdlib/math-base-special-pow';
import sin from '@stdlib/math-base-special-sin';

/**
 * The maths a replay may use (reddit/docs/plan.md, Spike B and M20; docs/decisions.md 2026-11-25).
 *
 * A run recorded on one device is replayed on another (Reddit's server, another player's browser), and it only ends
 * in the same place if every number comes out the same to the last bit. The standard fixes that for `+ - * /`,
 * `Math.sqrt`, `abs`, `floor`, `round`, `min` and `max`, and for nothing else: each engine rounds `Math.sin`, `cos`,
 * `tan`, `asin`, `atan2`, `hypot`, `pow` and `log` its own way (measured: Node, Chrome and an iPhone's JavaScriptCore
 * all differ), and a Competition run parted within 25 seconds.
 *
 * So the code a replay runs (src/game/sim/, session.ts, modes.ts, runlog.ts, src/core/) takes those from here, and
 * eslint forbids it the engine's own. These are stdlib's (`@stdlib/math-base-special-*`, Apache-2.0): ports of
 * FreeBSD's maths library to plain JavaScript, built from the exact operations only, so every engine gives the same
 * bits. None of this is our own maths, and nothing here may become so: a function that is not in the list (the sim
 * uses no `tan`, `exp`, `acos` or `atan` today) is added from stdlib, not written.
 *
 * `hypot` is the one exception to "from stdlib", and it is no approximation either: `Math.sqrt(x * x + y * y)` is three
 * exact operations, so the standard itself makes it the same everywhere. It is used in place of stdlib's because the
 * sim calls it more than anything else, it is faster, and the sim's lengths (pixels) are nowhere near the sizes where
 * the square overflows, which is all stdlib's longer form guards against.
 *
 * A change to anything here changes how a recorded run plays out: bump `SIM_VERSION` (src/game/runlog.ts).
 */
export const DMath = {
  sin,
  cos,
  asin,
  atan2,
  pow,
  /** The natural logarithm (`Math.log`). */
  log: ln,
  /** The length of (x, y). Two arguments only. */
  hypot: (x: number, y: number): number => Math.sqrt(x * x + y * y),
} as const;
