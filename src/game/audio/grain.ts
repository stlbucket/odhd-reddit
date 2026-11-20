import type { Rng } from '../../core/rng';
import type { SoundBackend, Voice } from './backend';

/**
 * A loop that can play faster without its pitch going up (the rustle of each moving sheep and
 * the panting, web/sheep/lib/sheep-audio.js grainVoice): rebuilt from 0.1 s grains, half overlapped with
 * triangle fades (they sum to a steady level). Each grain plays at normal speed; only how far
 * it steps through the recording follows `v.tempo`.
 */
export const GRAIN = 0.1;
export const HOP = 0.05;

/** Where the next grain starts in a recording of `duration` s, wrapped (pure; tested). */
export function grainStep(pos: number, tempo: number, duration: number): number {
  const end = duration - GRAIN - 0.02;
  return (((pos + HOP * tempo) % end) + end) % end;
}

export function grainVoice(be: SoundBackend, key: string, buf: AudioBuffer, start: number, rng: Rng, rate = 1): Voice {
  const ctx = be.ctx!;
  const v = be.chain(key, true);
  v.g!.gain.value = 0;
  v.tempo = 1;
  v.rate = rate;
  const end = buf.duration - GRAIN - 0.02;
  const wrap = (p: number) => ((p % end) + end) % end;
  let pos = wrap(start);
  let next = ctx.currentTime + 0.03;
  v.timer = setInterval(() => {
    const now = ctx.currentTime;
    if (next < now) next = now + 0.02; // the page was busy or hidden: carry on from now
    while (next < now + 0.12) {
      const src = ctx.createBufferSource();
      const env = ctx.createGain();
      src.buffer = buf;
      src.playbackRate.value = v.rate; // each sheep's own shade of pitch
      src.connect(env);
      env.connect(v.g!);
      env.gain.setValueAtTime(0, next);
      env.gain.linearRampToValueAtTime(1, next + GRAIN / 2);
      env.gain.linearRampToValueAtTime(0, next + GRAIN);
      src.start(next, wrap(pos + rng.range(-0.008, 0.008)), GRAIN);
      pos = grainStep(pos, v.tempo, buf.duration);
      next += HOP;
    }
  }, 25);
  be.started(key, `grain@${start.toFixed(2)}s`);
  return v;
}
