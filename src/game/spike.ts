import { fingerprintOf, replayRun, type Replay, type RunLog, type RunResult } from './runlog';
import type { Session } from './session';
import { DMath } from '../core/dmath';

/**
 * THROWAWAY (reddit/docs/plan.md, Spike B; issue #44): M5 deletes this file with the endpoint it serves.
 *
 * Spike B asks whether a run played on an iPhone (JavaScriptCore) replays to the same result on Reddit's server (V8).
 * This is what the two ends share: what the game hands the host when a run ends (`SpikeRun`), what the server answers
 * (`SpikeVerdict`), and the comparison itself (`judgeRun`), so the server's route and the tests run one copy.
 * Pure and DOM-free, like runlog.ts.
 */

/** The game takes a fingerprint of the live run about this often (in ticks of the run: once a second). */
export const CHECKPOINT_TICKS = 60;

/** The most checkpoints the server looks at: a run at its limit of 20,000 ticks has 333. */
export const MAX_CHECKPOINTS = 1000;

/** A fingerprint of the live game after `ticks` ticks of the run (`sessionFingerprint`). */
export type Checkpoint = [ticks: number, fingerprint: string];

type Fn = (a: number, b: number) => number;

/**
 * The maths the sim really calls (src/core/dmath.ts: stdlib's, and `hypot` from `sqrt`), each over arguments of the
 * sizes the sim gives it. These must come out the same on every engine: that is the whole point of dmath.ts.
 */
const SIM_MATHS: Record<string, Fn> = {
  sin: (a) => DMath.sin(a),
  cos: (a) => DMath.cos(a),
  asin: (a) => DMath.asin(a / 100),
  atan2: (a, b) => DMath.atan2(a, b),
  hypot: (a, b) => DMath.hypot(a, b),
  pow: (a, b) => DMath.pow(Math.abs(a), b / 50),
  log: (a) => DMath.log(Math.abs(a) + 1e-9),
  sqrt: (a) => Math.sqrt(Math.abs(a)),
};

/**
 * The engine's own versions of the same, which the sim no longer calls. Each engine rounds these its own way (it is
 * why the sim left them): they are probed only so the box can say that the two engines do differ, and that the sim's
 * maths is alike all the same.
 */
/* eslint-disable no-restricted-properties */
const ENGINE_MATHS: Record<string, Fn> = {
  sin: (a) => Math.sin(a),
  cos: (a) => Math.cos(a),
  asin: (a) => Math.asin(a / 100),
  atan2: (a, b) => Math.atan2(a, b),
  hypot: (a, b) => Math.hypot(a, b),
  pow: (a, b) => Math.pow(Math.abs(a), b / 50),
  log: (a) => Math.log(Math.abs(a) + 1e-9),
};
/* eslint-enable no-restricted-properties */

function probe(fns: Record<string, Fn>): Record<string, string> {
  const out: Record<string, string> = {};
  const one = new Float64Array(1);
  const bytes = new Uint8Array(one.buffer);
  for (const [name, f] of Object.entries(fns)) {
    let seed = 12345;
    const arg = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296) * 200 - 100; // not the sim's Rng: nothing here reaches a run
    let h = 2166136261;
    for (let i = 0; i < 20_000; i++) {
      one[0] = f(arg(), arg());
      for (let k = 0; k < 8; k++) h = Math.imul(h ^ bytes[k]!, 16777619);
    }
    out[name] = (h >>> 0).toString(16).padStart(8, '0');
  }
  return out;
}

/**
 * What the sim's maths comes to on this engine: for each function the sim calls, a fingerprint of its results over
 * the same 20,000 arguments, every bit of every result. Two engines that give one function the same fingerprint
 * round it alike (on these arguments); a function whose fingerprints differ is one a run can part on. About 20 ms.
 */
export function mathsProbe(): Record<string, string> {
  return probe(SIM_MATHS);
}

/** The same of the engine's own `Math.sin` and its relatives, which the sim does not call. */
export function engineMathsProbe(): Record<string, string> {
  return probe(ENGINE_MATHS);
}

/** What the game hands the host when a run ends. */
export interface SpikeRun {
  log: RunLog;
  /** `sessionFingerprint` of the LIVE game at the tick the log ends on: where the player's own device left everything. */
  fingerprint: string;
  /** The same, taken during the run, oldest first. They tell where two runs part. */
  checkpoints: Checkpoint[];
  /** Sheep in the flock: what a replay costs grows with it. */
  sheep: number;
  /** `mathsProbe` of the device that played: the sim's maths, which must be the same everywhere. */
  maths: Record<string, string>;
  /** `engineMathsProbe` of the device that played: the engine's own, which the sim does not call. */
  engineMaths: Record<string, string>;
  /** Why this run is not one to send (it would be refused), or null. */
  skipped: null | 'not-fresh' | 'tuned';
}

/** What is posted: a `SpikeRun` without `skipped`. A bare run log is taken too, and judged on its score alone. */
export type SpikeBody = Pick<SpikeRun, 'log'> & Partial<Pick<SpikeRun, 'fingerprint' | 'checkpoints' | 'maths' | 'engineMaths'>>;

export interface SpikeVerdict {
  /** Sheep in the replayed flock. */
  sheep: number;
  /** Ticks the replay played: the log's, unless it gave up. */
  ticksReplayed: number;
  /**
   * The replay ran out of its time budget and stopped at `ticksReplayed`: no result and no final fingerprint were
   * reached, and `same` speaks only of the checkpoints up to there.
   */
  gaveUp: boolean;
  /** What the log says the run came to. */
  claimed: RunResult;
  /** What the replay itself reached (null: it gave up). */
  replayed: RunResult | null;
  /** The two results are the same (null: it gave up). */
  matches: boolean | null;
  /** `replayFingerprint` of the replay: the final positions and the result, as 8 hex digits (null: it gave up). */
  fingerprint: string | null;
  /** The fingerprint the sender took of its own live game, or null: none was sent. */
  claimedFingerprint: string | null;
  /** The two fingerprints are the same; null with nothing to compare. */
  fingerprintMatches: boolean | null;
  checkpoints: {
    /** How many were compared, and how many of them were the same. */
    sent: number;
    same: number;
    /** The last checkpoint, in ticks of the run, at which the two still agreed (null: none did). */
    lastSame: number | null;
    /** The first at which they did not (null: all agreed). The runs part after `lastSame` and by this tick. */
    firstDiff: number | null;
  };
  /** Everything compared is the same: the result, and the fingerprints and checkpoints that were sent and reached. */
  same: boolean;
  /**
   * The functions of the sim's maths (`mathsProbe`) the sender's engine rounds differently from the one that
   * replayed, or null: none was sent. It must be empty. It is not part of `same`: it says why two runs may part, not
   * whether these two did.
   */
  mathsDiffer: string[] | null;
  /** The same of the engine's own maths (`engineMathsProbe`), which the sim does not call: expected to differ. */
  engineMathsDiffer: string[] | null;
}

/** The fingerprint of a live session as it stands: `replayFingerprint` of a replay that ended here is the same text. */
export function sessionFingerprint(s: Session): string {
  return fingerprintOf(s.bodies(), s.runLog().claimed);
}

const isCheckpoint = (c: unknown): c is Checkpoint => Array.isArray(c) && Number.isInteger(c[0]) && typeof c[1] === 'string';

const differ = (mine: Record<string, string>, theirs: unknown): string[] | null =>
  typeof theirs === 'object' && theirs !== null ? Object.keys(mine).filter((name) => (theirs as Record<string, unknown>)[name] !== mine[name]) : null;

/** Thrown out of the replay when its time is up. */
const OUT_OF_TIME = Symbol('out of time');

/**
 * Replay `body.log` and compare it with what the sender says of its own game: the result, the final fingerprint and
 * every checkpoint. A refusal is `replayRun`'s own. Checkpoints that are not `[ticks, fingerprint]` are left out.
 *
 * `budgetMs`: the replay gives up once it has taken this long (looked at every `CHECKPOINT_TICKS` ticks) and the
 * verdict then covers the checkpoints up to there: a server with a limit on a request answers with what it found
 * and is not cut off with nothing. `now` is the clock, in milliseconds.
 */
export function judgeRun(body: SpikeBody, budgetMs = Infinity, now: () => number = () => performance.now()): { ok: true; verdict: SpikeVerdict } | Extract<Replay, { ok: false }> {
  const marks = new Map<number, string>();
  if (Array.isArray(body.checkpoints)) for (const c of body.checkpoints.slice(0, MAX_CHECKPOINTS)) if (isCheckpoint(c)) marks.set(c[0], c[1]);
  let same = 0;
  let lastSame: number | null = null;
  let firstDiff: number | null = null;
  let sheep = -1;
  let played = 0;
  const began = now();
  let r: Replay | null = null;
  try {
    r = replayRun(body.log, (ticks, s) => {
      played = ticks;
      if (sheep < 0) sheep = s.sim.sheep.length;
      const theirs = marks.get(ticks);
      if (theirs !== undefined) {
        if (theirs === sessionFingerprint(s)) {
          same++;
          if (firstDiff === null) lastSame = ticks;
        } else firstDiff ??= ticks;
      }
      if (ticks % CHECKPOINT_TICKS === 0 && ticks < body.log.ticks && now() - began > budgetMs) throw OUT_OF_TIME;
    });
  } catch (error) {
    if (error !== OUT_OF_TIME) throw error;
  }
  if (r && !r.ok) return r;
  const fingerprint = r ? fingerprintOf(r.bodies, r.result) : null;
  const claimedFingerprint = typeof body.fingerprint === 'string' ? body.fingerprint : null;
  const fingerprintMatches = claimedFingerprint === null || fingerprint === null ? null : claimedFingerprint === fingerprint;
  const reached = r ? body.log.ticks : played;
  const sent = [...marks.keys()].filter((t) => t >= 1 && t <= reached).length;
  return {
    ok: true,
    verdict: {
      sheep: r && sheep < 0 ? r.bodies.length - 1 : sheep,
      ticksReplayed: reached,
      gaveUp: !r,
      claimed: body.log.claimed,
      replayed: r ? r.result : null,
      matches: r ? r.matches : null,
      fingerprint,
      claimedFingerprint,
      fingerprintMatches,
      checkpoints: { sent, same, lastSame, firstDiff },
      same: (r ? r.matches : true) && fingerprintMatches !== false && firstDiff === null,
      mathsDiffer: differ(mathsProbe(), body.maths),
      engineMathsDiffer: differ(engineMathsProbe(), body.engineMaths),
    },
  };
}
