/** Frame-time statistics for smoke runs. Pure functions (tested in Node). */

export interface FrameTimeStats {
  count: number;
  mean: number;
  min: number;
  max: number;
  p50: number;
  p90: number;
  p95: number;
  p99: number;
}

/** Nearest-rank percentile (`p` in 0..100) of an ascending-sorted array. */
export function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank - 1))] ?? 0;
}

/** Summarize frame times in milliseconds; values are rounded to 0.01 ms. */
export function frameTimeStats(samples: readonly number[]): FrameTimeStats {
  const s = samples.filter((v) => Number.isFinite(v) && v >= 0).sort((a, b) => a - b);
  const r = (v: number) => Math.round(v * 100) / 100;
  const sum = s.reduce((a, b) => a + b, 0);
  return {
    count: s.length,
    mean: r(s.length ? sum / s.length : 0),
    min: r(s[0] ?? 0),
    max: r(s[s.length - 1] ?? 0),
    p50: r(percentile(s, 50)),
    p90: r(percentile(s, 90)),
    p95: r(percentile(s, 95)),
    p99: r(percentile(s, 99)),
  };
}

/** FNV-1a hash of a string as 8 hex digits: a cheap fingerprint of the game state. */
export function fingerprint(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Smoke URL params: `?smoke=1&frames=N&warmup=W` (the seed comes from `?seed=`). */
export interface SmokeParams {
  smoke: boolean;
  frames: number;
  warmup: number;
}

export function smokeParams(search: string): SmokeParams {
  const q = new URLSearchParams(search);
  const int = (key: string, fallback: number, max: number) => {
    const v = Number.parseInt(q.get(key) ?? '', 10);
    return Number.isFinite(v) && v >= 0 ? Math.min(v, max) : fallback;
  };
  return {
    smoke: q.get('smoke') === '1' || q.get('smoke') === 'true',
    frames: Math.max(1, int('frames', 300, 100_000)),
    warmup: int('warmup', 10, 10_000),
  };
}
