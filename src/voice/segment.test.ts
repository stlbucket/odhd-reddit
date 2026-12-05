import { describe, expect, it } from 'vitest';
import { Segmenter } from './segment';

const RATE = 48000;
const N = 2048;
const quiet = (): Float32Array => new Float32Array(N).fill(0.001);
const sound = (): Float32Array => Float32Array.from({ length: N }, (_, i) => 0.3 * Math.sin(i / 7));
/** Feed so many seconds of one kind; answers the utterances that came out. */
function run(seg: Segmenter, make: () => Float32Array, secs: number): Float32Array[] {
  const out: Float32Array[] = [];
  for (let t = 0; t < secs; t += N / RATE) {
    const u = seg.feed(make());
    if (u) out.push(u);
  }
  return out;
}

describe('cutting what is heard into utterances', () => {
  it('a phrase with quiet round it is one utterance, with a little of the quiet before and after', () => {
    const seg = new Segmenter(RATE);
    expect(run(seg, quiet, 1)).toHaveLength(0);
    expect(run(seg, sound, 0.7)).toHaveLength(0);
    const out = run(seg, quiet, 1);
    expect(out).toHaveLength(1);
    const secs = out[0]!.length / RATE;
    expect(secs).toBeGreaterThan(0.7 + 0.2 + 0.25);
    expect(secs).toBeLessThan(0.7 + 0.3 + 0.45);
    expect(seg.stats).toMatchObject({ cut: 1, tooLong: 0 });
  });

  it('a short gap inside a phrase does not cut it; two phrases a second apart are two', () => {
    const seg = new Segmenter(RATE);
    run(seg, quiet, 0.5);
    const one = [...run(seg, sound, 0.4), ...run(seg, quiet, 0.15), ...run(seg, sound, 0.4), ...run(seg, quiet, 1)];
    expect(one).toHaveLength(1);
    const two = [...run(seg, sound, 0.5), ...run(seg, quiet, 1), ...run(seg, sound, 0.5), ...run(seg, quiet, 1)];
    expect(two).toHaveLength(2);
  });

  it('talk that goes on is dropped whole, and the next phrase after a pause is heard again', () => {
    const seg = new Segmenter(RATE);
    run(seg, quiet, 0.5);
    expect([...run(seg, sound, 6), ...run(seg, quiet, 1)]).toHaveLength(0);
    expect(seg.stats.tooLong).toBe(1);
    expect([...run(seg, sound, 0.6), ...run(seg, quiet, 1)]).toHaveLength(1);
  });

  it('a noisy room raises the bar: what was sound in a quiet room is not in a loud one', () => {
    const seg = new Segmenter(RATE);
    const hum = (): Float32Array => new Float32Array(N).fill(0.15);
    run(seg, quiet, 0.5);
    // a hum that starts and never stops is first taken for talk, then for the room
    expect(run(seg, hum, 12)).toHaveLength(0);
    expect(seg.stats.room).toBeGreaterThan(0.1);
    expect(seg.stats.cut).toBe(0);
    // and a phrase at the level that was sound in the quiet room is under the bar now
    expect([...run(seg, sound, 0.6), ...run(seg, hum, 1)]).toHaveLength(0);
  });
});
