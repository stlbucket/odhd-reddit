import type { AmbienceZone, Attenuation, AudioBus, DuckingSpec, RuntimeSlot } from './data';
import { evalCurve } from './params';

export function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}

export function gainToDb(g: number): number {
  return g <= 0 ? -Infinity : 20 * Math.log10(g);
}

/** Pitch spread in cents to a playback-rate multiplier. */
export function centsToRate(cents: number): number {
  return Math.pow(2, cents / 1200);
}

/** ± `spread` from one uniform draw in [0, 1). */
export function spread(amount: number, draw: number): number {
  return amount === 0 ? 0 : (2 * draw - 1) * amount;
}

/** The bus a slot plays on (the playback override, else the slot's bus). */
export function slotBus(slot: RuntimeSlot): AudioBus {
  return slot.playback.bus ?? slot.bus;
}

/**
 * Whether speech ducks this slot's bus: the slot's `ducks_under_speech`, else Music, Ambience
 * and Effects duck and UI and Voice don't (`PlaybackSpec::ducks_under_speech`).
 */
export function ducksUnderSpeech(bus: AudioBus, override: boolean | null | undefined): boolean {
  if (override != null) return override;
  return bus === 'music' || bus === 'ambience' || bus === 'effects';
}

/**
 * dB a bus's ducked path sits at while someone speaks (`duck_db` by bus name; absent: 0). Which
 * voices take the ducked path is [`ducksUnderSpeech`].
 */
export function duckDb(ducking: DuckingSpec, bus: AudioBus): number {
  const v = ducking.duck_db[bus];
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(0, v) : 0;
}

/**
 * Distance attenuation, 0–1, at `distCm` from the emitter. Full level at the emitter, silent at
 * `radius_cm` and beyond. `linear` falls straight; `log` falls fast near the emitter
 * (`1 − log10(1 + 9d/r)`); `inverse` is `1/(1 + 9d/r)` rescaled to reach 0 at the radius;
 * `custom` reads `[distance_cm, gain]` points. No attenuation (or radius 0): 1.
 */
export function attenuationGain(att: Attenuation | null | undefined, distCm: number): number {
  if (!att || !(att.radius_cm > 0)) return 1;
  const d = Math.max(0, distCm);
  if (att.falloff === 'custom') {
    const y = evalCurve(att.curve, d);
    if (y != null) return Math.min(1, Math.max(0, y));
  }
  if (d >= att.radius_cm) return 0;
  const x = d / att.radius_cm;
  switch (att.falloff) {
    case 'log':
      return Math.max(0, 1 - Math.log10(1 + 9 * x));
    case 'inverse':
      return Math.max(0, (1 / (1 + 9 * x) - 0.1) / 0.9);
    default:
      return 1 - x;
  }
}

/**
 * An ambience zone's level, 0–1, for a listener at `posCm`: full inside `radius_cm`, fading
 * linearly to 0 over `fade_cm` beyond it (no fade: a hard edge).
 */
export function zoneLevel(z: AmbienceZone, posCm: readonly [number, number, number]): number {
  const d = Math.hypot(posCm[0] - z.center[0], posCm[1] - z.center[1], posCm[2] - z.center[2]);
  if (d <= z.radius_cm) return 1;
  if (z.fade_cm <= 0) return 0;
  return Math.max(0, 1 - (d - z.radius_cm) / z.fade_cm);
}

/**
 * Every zone's level, with `follows`: a zone that follows another plays at its own level times
 * the followed zone's (resolved to depth 8, so a cycle can't loop forever).
 */
export function zoneLevels(
  zones: readonly AmbienceZone[],
  posCm: readonly [number, number, number],
): Map<string, number> {
  const own = new Map<string, number>();
  for (const z of zones) own.set(z.key.toLowerCase(), zoneLevel(z, posCm));
  const out = new Map<string, number>();
  for (const z of zones) {
    let level = own.get(z.key.toLowerCase()) ?? 0;
    let f = z.follows;
    for (let depth = 0; f && depth < 8; depth++) {
      const key = f.toLowerCase();
      level *= own.get(key) ?? 0;
      f = zones.find((q) => q.key.toLowerCase() === key)?.follows ?? null;
    }
    out.set(z.key, level);
  }
  return out;
}
