import { MASTER_SAMPLE_RATE, type LoopPoints, type MusicSpec, type RuntimeEntry } from './data';

/** Where a sting lands: now, or on the next beat, bar or phrase of the playing music. */
export type Quantize = 'now' | 'beat' | 'bar' | 'phrase';

/** Beats per bar from a meter like `4/4` or `6/8` (default 4). */
export function beatsPerBar(meter: string | null | undefined): number {
  const n = Number.parseInt((meter ?? '').split('/')[0] ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : 4;
}

/**
 * The next grid point (seconds of the music's own timeline) at or after `pos` seconds: a beat,
 * a bar or a phrase (`phrase_bars` bars, default 4) from `grid_offset_ms`. No `bpm`, or
 * `now`: `pos` itself.
 */
export function nextGridPoint(music: MusicSpec | null | undefined, pos: number, q: Quantize): number {
  if (!music || q === 'now' || !(music.bpm != null && music.bpm > 0)) return pos;
  const beat = 60 / music.bpm;
  const unitBeats = q === 'beat' ? 1 : q === 'bar' ? beatsPerBar(music.meter) : beatsPerBar(music.meter) * (music.phrase_bars ?? 4);
  const step = beat * unitBeats;
  const offset = (music.grid_offset_ms ?? 0) / 1000;
  if (pos <= offset) return offset;
  const n = Math.ceil((pos - offset) / step - 1e-9);
  return offset + n * step;
}

/**
 * The music's timeline position (seconds) `elapsed` seconds after it started, for a buffer of
 * `durationS` with an optional loop region: it plays to `loopEnd`, then wraps to `loopStart`.
 */
export function musicPosition(elapsed: number, durationS: number, loop: LoopRegion | null): number {
  if (!loop) return durationS > 0 ? Math.min(elapsed, durationS) : elapsed;
  if (elapsed < loop.end) return elapsed;
  const len = loop.end - loop.start;
  if (len <= 0) return loop.start;
  return loop.start + ((elapsed - loop.end) % len);
}

/** A loop region in seconds. */
export interface LoopRegion {
  start: number;
  end: number;
}

export function samplesToSeconds(samples: number): number {
  return samples / MASTER_SAMPLE_RATE;
}

/**
 * How an entry loops: its own loop points, else the slot's music loop points, else the whole
 * file when the slot is a `loop`/`intro_loop` or the entry's role is `loop`. Null: plays once.
 * An `intro_loop` file plays from 0, through the intro, into the region, then repeats the region.
 */
export function loopRegionFor(entry: RuntimeEntry, music: MusicSpec | null | undefined): LoopRegion | null | 'whole' {
  const lp: LoopPoints | null | undefined = entry.loop ?? music?.loop;
  if (lp && lp.end_sample > lp.start_sample) {
    return { start: samplesToSeconds(lp.start_sample), end: samplesToSeconds(lp.end_sample) };
  }
  const form = music?.form;
  if (form === 'loop' || form === 'intro_loop' || entry.role === 'loop') {
    if (form === 'intro_loop' && music?.intro_end_sample != null && music.intro_end_sample > 0) {
      return { start: samplesToSeconds(music.intro_end_sample), end: Number.POSITIVE_INFINITY };
    }
    return 'whole';
  }
  return null;
}
