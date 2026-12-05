/**
 * Sound at the microphone's rate (44.1 or 48 kHz) to the model's 16 kHz, a stretch at a time. A low-pass filter
 * first (what is above half the new rate would come back as noise), then each output sample read between two
 * filtered ones. It carries its place from one stretch to the next: a resampler that starts again at every stretch
 * puts a click at each seam, and the recogniser then hears half of what is said (measured 2026-12-04).
 * No imports: the tools that measure the recogniser in Node read this file as it is.
 */
const TAPS = 48;

/** A windowed-sinc low-pass: `cutoff` as a share of the input rate. Its taps sum to 1. */
function lowPass(cutoff: number): Float32Array {
  const taps = new Float32Array(TAPS);
  const mid = (TAPS - 1) / 2;
  let sum = 0;
  for (let i = 0; i < TAPS; i++) {
    const x = i - mid;
    const sinc = x === 0 ? 2 * cutoff : Math.sin(2 * Math.PI * cutoff * x) / (Math.PI * x);
    taps[i] = sinc * (0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (TAPS - 1)));
    sum += taps[i]!;
  }
  for (let i = 0; i < TAPS; i++) taps[i]! /= sum;
  return taps;
}

export class Resampler {
  private readonly step: number;
  private readonly taps: Float32Array;
  /** The input not yet used up: the filter's reach back, and whatever the last stretch left over. */
  private held = new Float32Array(0);
  /** Where the next output sample is, in `held`'s samples, counted from its `TAPS`th. */
  private at = 0;

  constructor(
    readonly from: number,
    readonly to: number,
  ) {
    this.step = from / to;
    this.taps = lowPass(Math.min(0.5, (0.45 * to) / from));
  }

  private filtered(buf: Float32Array, i: number): number {
    let v = 0;
    for (let k = 0; k < TAPS; k++) v += buf[i + k]! * this.taps[k]!;
    return v;
  }

  /** The next stretch in, as much as it makes out. Nothing is lost between calls. */
  feed(samples: Float32Array): Float32Array {
    if (this.from === this.to) return samples;
    const buf = new Float32Array(this.held.length + samples.length);
    buf.set(this.held);
    buf.set(samples, this.held.length);
    // an output sample at `at` reads the filter at floor(at) and the one after: buf[floor(at) .. floor(at) + TAPS]
    const last = buf.length - TAPS - 1;
    const out = new Float32Array(Math.max(0, Math.ceil((last - this.at) / this.step) + 1));
    let n = 0;
    while (Math.floor(this.at) <= last) {
      const i = Math.floor(this.at);
      const part = this.at - i;
      const a = this.filtered(buf, i);
      out[n++] = part === 0 ? a : a + (this.filtered(buf, i + 1) - a) * part;
      this.at += this.step;
    }
    const used = Math.min(Math.floor(this.at), buf.length);
    this.held = buf.slice(used);
    this.at -= used;
    return out.subarray(0, n);
  }
}
