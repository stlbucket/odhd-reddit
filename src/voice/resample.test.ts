import { describe, expect, it } from 'vitest';
import { Resampler } from './resample';

const tone = (hz: number, rate: number, secs: number): Float32Array => Float32Array.from({ length: Math.round(rate * secs) }, (_, i) => Math.sin((2 * Math.PI * hz * i) / rate));
const peak = (x: Float32Array): number => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

/** Fed in stretches of 2048, as the page's audio arrives. */
function through(r: Resampler, x: Float32Array): Float32Array {
  const parts: number[] = [];
  for (let o = 0; o < x.length; o += 2048) parts.push(...r.feed(x.subarray(o, o + 2048)));
  return Float32Array.from(parts);
}

describe('the microphone\'s rate to the model\'s', () => {
  it('a second of sound is a second of sound, from 48 kHz and from 44.1 kHz', () => {
    for (const rate of [48000, 44100]) {
      const out = through(new Resampler(rate, 16000), tone(440, rate, 1));
      expect(Math.abs(out.length - 16000)).toBeLessThan(40);
    }
  });

  it('a voice\'s pitch comes through whole and with no click at a seam; what is above the new rate\'s half is taken out', () => {
    for (const rate of [48000, 44100]) {
      const out = through(new Resampler(rate, 16000), tone(1000, rate, 1)).subarray(200);
      expect(peak(out)).toBeGreaterThan(0.95);
      expect(peak(out)).toBeLessThan(1.05);
      // a 1 kHz tone at 16 kHz never moves more than 2·sin(π/16) between two samples: a seam's click would
      let jump = 0;
      for (let i = 1; i < out.length; i++) jump = Math.max(jump, Math.abs(out[i]! - out[i - 1]!));
      expect(jump).toBeLessThan(0.42);
      expect(peak(through(new Resampler(rate, 16000), tone(12000, rate, 1)).subarray(200))).toBeLessThan(0.05);
    }
  });

  it('sound already at the model\'s rate is passed as it is', () => {
    const x = tone(440, 16000, 0.1);
    expect(new Resampler(16000, 16000).feed(x)).toBe(x);
  });
});
