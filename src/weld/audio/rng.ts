/**
 * The runtime's own random numbers (variation picks, pitch and volume spread). Audio never feeds
 * the simulation, so it doesn't use the game's seeded RNG; it is seedable for tests.
 * (mulberry32; `Math.random` is off limits in Weld game code.)
 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A generator seeded from the clock. */
export function clockRandom(): () => number {
  return mulberry32(Date.now() ^ Math.floor((globalThis.performance?.now() ?? 0) * 1000));
}
