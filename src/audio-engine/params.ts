import type { ParamSpec, RuntimeSlot } from './data';

/** Piecewise-linear `[x, y]` curve, clamped at both ends. An empty curve returns null. */
export function evalCurve(curve: readonly [number, number][] | undefined, x: number): number | null {
  if (!curve || curve.length === 0) return null;
  const first = curve[0]!;
  if (x <= first[0]) return first[1];
  for (let i = 1; i < curve.length; i++) {
    const [x1, y1] = curve[i]!;
    const [x0, y0] = curve[i - 1]!;
    if (x <= x1) return x1 === x0 ? y1 : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return curve[curve.length - 1]![1];
}

/** Where `x` sits in `[min, max]`, 0–1. */
export function unit(range: [number, number], x: number): number {
  const [a, b] = range;
  if (b === a) return 0;
  return Math.min(1, Math.max(0, (x - a) / (b - a)));
}

/** What a slot's parameters do to one play. */
export interface ParamEffects {
  /** dB added to the voice (volume curves; no curve: 0). */
  volumeDb: number;
  /** Playback-rate multiplier (pitch curves; no curve: 1). */
  pitch: number;
  /** 0–1 low-pass openness, or null when no parameter drives brightness. */
  brightness: number | null;
  /** The sub-pool a `sub_pool` parameter picks, or null. */
  subPool: string | null;
  /** 0 (first sub-pool) … 1 (second) for a `crossfade` parameter, or null. */
  crossfade: number | null;
}

/**
 * The sub-pool a `sub_pool` parameter picks: the curve's `y` (rounded) indexes `sub_pools`;
 * without a curve, the range is split evenly over the sub-pools in order.
 */
export function subPoolFor(slot: RuntimeSlot, p: ParamSpec, x: number): string | null {
  const n = slot.sub_pools.length;
  if (n === 0) return null;
  const y = evalCurve(p.curve, x);
  const i = y != null ? Math.round(y) : Math.floor(unit(p.range, x) * n);
  return slot.sub_pools[Math.min(n - 1, Math.max(0, i))]!.name;
}

/** Evaluate every parameter the game set for one slot. Unknown parameter names are ignored. */
export function paramEffects(slot: RuntimeSlot, values: Readonly<Record<string, number>>): ParamEffects {
  const fx: ParamEffects = { volumeDb: 0, pitch: 1, brightness: null, subPool: null, crossfade: null };
  for (const p of slot.params) {
    const x = values[p.name];
    if (typeof x !== 'number' || !Number.isFinite(x)) continue;
    switch (p.drives) {
      case 'volume':
        fx.volumeDb += evalCurve(p.curve, x) ?? 0;
        break;
      case 'pitch':
        fx.pitch *= evalCurve(p.curve, x) ?? 1;
        break;
      case 'brightness':
        fx.brightness = Math.min(1, Math.max(0, evalCurve(p.curve, x) ?? unit(p.range, x)));
        break;
      case 'sub_pool':
        if (slot.select.sub_pool_by == null || slot.select.sub_pool_by === p.name) {
          fx.subPool = subPoolFor(slot, p, x);
        }
        break;
      case 'crossfade':
        fx.crossfade = Math.min(1, Math.max(0, evalCurve(p.curve, x) ?? unit(p.range, x)));
        break;
      default:
        break;
    }
  }
  return fx;
}

/** Low-pass cutoff (Hz) for a 0–1 brightness: 20 Hz … 20 kHz on a log scale. */
export function brightnessToHz(b: number): number {
  return 20 * Math.pow(1000, Math.min(1, Math.max(0, b)));
}

/** Equal-power crossfade gains `[first, second]` for `t` in 0–1. */
export function crossfadeGains(t: number): [number, number] {
  const c = Math.min(1, Math.max(0, t));
  return [Math.cos((c * Math.PI) / 2), Math.sin((c * Math.PI) / 2)];
}
