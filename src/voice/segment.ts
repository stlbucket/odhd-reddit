/**
 * Cuts what the microphone hears into utterances: a stretch of sound with quiet before and after it. The recogniser
 * is given one utterance at a time, each on a fresh start (recogniser.ts), because fed one endless stream it goes
 * stale and misses four phrases in ten (measured 2026-12-04, synthesised voices and the owner's own).
 * No imports: the tools that measure the recogniser in Node read this file as it is.
 */

/** Sound kept from before an utterance was noticed: the soft start of a word is under the bar. */
export const BEFORE_S = 0.2;
/** Quiet this long ends an utterance. Shorter cuts `that'll … do` in two; longer is that much later an answer. */
export const END_QUIET_S = 0.25;
/** Longer than this is talk, not a command: it is dropped whole, which is also what keeps a conversation from giving commands. */
export const LONGEST_S = 2.5;
/** A stretch is sound when its loudest sample is over this, or over three times the room's own level when that is more. */
export const LEAST_LEVEL = 0.02;
const OVER_ROOM = 3;

export interface SegmentStats {
  /** Utterances handed on. */
  cut: number;
  /** Dropped as too long to be a command. */
  tooLong: number;
  /** The room's level as it now stands, and the loudest sample heard: 0 to 1. */
  room: number;
  loudest: number;
}

export class Segmenter {
  readonly stats: SegmentStats = { cut: 0, tooLong: 0, room: 0, loudest: 0 };
  private before: Float32Array[] = [];
  private beforeLen = 0;
  private parts: Float32Array[] | null = null;
  private len = 0;
  private quiet = 0;
  /** Inside talk that has already run too long: nothing is kept until it is quiet again. */
  private talking = false;

  constructor(readonly rate: number) {}

  /** The next stretch in. Answers the utterance it ends, whole, at the microphone's rate; else null. */
  feed(samples: Float32Array): Float32Array | null {
    let peak = 0;
    for (const v of samples) peak = Math.max(peak, Math.abs(v));
    const st = this.stats;
    st.loudest = Math.max(st.loudest, peak);
    const loud = peak >= Math.max(LEAST_LEVEL, st.room * OVER_ROOM);
    if (!this.parts && !this.talking) {
      if (!loud) {
        st.room = st.room === 0 ? peak : st.room * 0.95 + peak * 0.05;
        this.before.push(samples);
        this.beforeLen += samples.length;
        while (this.before.length > 1 && this.beforeLen - this.before[0]!.length >= BEFORE_S * this.rate) this.beforeLen -= this.before.shift()!.length;
        return null;
      }
      this.parts = [...this.before];
      this.len = this.beforeLen;
      this.before = [];
      this.beforeLen = 0;
      this.quiet = 0;
    }
    this.quiet = loud ? 0 : this.quiet + samples.length / this.rate;
    if (this.talking) {
      // a sound that never stops is the room, not talk: the room's level creeps up to it until it counts as quiet
      st.room = st.room * 0.98 + peak * 0.02;
      if (this.quiet >= END_QUIET_S) this.talking = false;
      return null;
    }
    const parts = this.parts!;
    parts.push(samples);
    this.len += samples.length;
    if (this.quiet >= END_QUIET_S) {
      const out = new Float32Array(this.len);
      let at = 0;
      for (const p of parts) {
        out.set(p, at);
        at += p.length;
      }
      this.parts = null;
      st.cut++;
      return out;
    }
    if (this.len / this.rate - this.quiet > LONGEST_S + BEFORE_S) {
      this.parts = null;
      this.talking = true;
      st.tooLong++;
    }
    return null;
  }
}
