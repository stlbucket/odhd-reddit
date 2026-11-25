import { fingerprintOf, replayRun, type Replay, type RunLog, type RunResult } from './runlog';
import type { Session } from './session';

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

/**
 * The maths functions the sim calls whose last digit an engine may round its own way (`sqrt` and the arithmetic are
 * fixed by the standard; these are not), each over arguments of the sizes the sim gives it.
 */
const MATHS: Record<string, (a: number, b: number) => number> = {
  sin: (a) => Math.sin(a),
  cos: (a) => Math.cos(a),
  tan: (a) => Math.tan(a),
  asin: (a) => Math.asin(a / 100),
  atan2: (a, b) => Math.atan2(a, b),
  hypot: (a, b) => Math.hypot(a, b),
  pow: (a, b) => Math.pow(Math.abs(a), b / 50),
  log: (a) => Math.log(Math.abs(a) + 1e-9),
  sqrt: (a) => Math.sqrt(Math.abs(a)),
};

/**
 * What this engine's maths comes to: for each function of `MATHS`, a fingerprint of its results over the same 20,000
 * arguments, every bit of every result. Two engines that give one function the same fingerprint round it alike (on
 * these arguments); a function whose fingerprints differ is one a run can part on. About 10 ms.
 */
export function mathsProbe(): Record<string, string> {
  const out: Record<string, string> = {};
  const one = new Float64Array(1);
  const bytes = new Uint8Array(one.buffer);
  for (const [name, f] of Object.entries(MATHS)) {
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

/** What the game hands the host when a run ends. */
export interface SpikeRun {
  log: RunLog;
  /** `sessionFingerprint` of the LIVE game at the tick the log ends on: where the player's own device left everything. */
  fingerprint: string;
  /** The same, taken during the run, oldest first. They tell where two runs part. */
  checkpoints: Checkpoint[];
  /** `mathsProbe` of the device that played. */
  maths: Record<string, string>;
  /** Why this run is not one to send (it would be refused), or null. */
  skipped: null | 'not-fresh' | 'tuned';
}

/** What is posted: a `SpikeRun` without `skipped`. A bare run log is taken too, and judged on its score alone. */
export type SpikeBody = Pick<SpikeRun, 'log'> & Partial<Pick<SpikeRun, 'fingerprint' | 'checkpoints' | 'maths'>>;

export interface SpikeVerdict {
  /** What the log says the run came to. */
  claimed: RunResult;
  /** What the replay itself reached. */
  replayed: RunResult;
  /** The two results are the same. */
  matches: boolean;
  /** `replayFingerprint` of the replay: the final positions and the result, as 8 hex digits. */
  fingerprint: string;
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
  /** Everything compared is the same: the result, and the fingerprints and checkpoints that were sent. */
  same: boolean;
  /**
   * The maths functions the sender's engine rounds differently from the one that replayed (`mathsProbe`), or null:
   * none was sent. It is not part of `same`: it says why two runs may part, not whether these two did.
   */
  mathsDiffer: string[] | null;
}

/** The fingerprint of a live session as it stands: `replayFingerprint` of a replay that ended here is the same text. */
export function sessionFingerprint(s: Session): string {
  return fingerprintOf(s.bodies(), s.runLog().claimed);
}

const isCheckpoint = (c: unknown): c is Checkpoint => Array.isArray(c) && Number.isInteger(c[0]) && typeof c[1] === 'string';

/**
 * Replay `body.log` and compare it with what the sender says of its own game: the result, the final fingerprint and
 * every checkpoint. A refusal is `replayRun`'s own. Checkpoints that are not `[ticks, fingerprint]` are left out.
 */
export function judgeRun(body: SpikeBody): { ok: true; verdict: SpikeVerdict } | Extract<Replay, { ok: false }> {
  const marks = new Map<number, string>();
  if (Array.isArray(body.checkpoints)) for (const c of body.checkpoints.slice(0, MAX_CHECKPOINTS)) if (isCheckpoint(c)) marks.set(c[0], c[1]);
  let same = 0;
  let lastSame: number | null = null;
  let firstDiff: number | null = null;
  const r = replayRun(body.log, (ticks, s) => {
    const theirs = marks.get(ticks);
    if (theirs === undefined) return;
    if (theirs === sessionFingerprint(s)) {
      same++;
      if (firstDiff === null) lastSame = ticks;
    } else firstDiff ??= ticks;
  });
  if (!r.ok) return r;
  const fingerprint = fingerprintOf(r.bodies, r.result);
  const claimedFingerprint = typeof body.fingerprint === 'string' ? body.fingerprint : null;
  const fingerprintMatches = claimedFingerprint === null ? null : claimedFingerprint === fingerprint;
  const mine = mathsProbe();
  const theirs = body.maths;
  const mathsDiffer = typeof theirs === 'object' && theirs !== null ? Object.keys(mine).filter((name) => theirs[name] !== mine[name]) : null;
  const sent = [...marks.keys()].filter((t) => t >= 1 && t <= body.log.ticks).length;
  return {
    ok: true,
    verdict: {
      claimed: body.log.claimed,
      replayed: r.result,
      matches: r.matches,
      fingerprint,
      claimedFingerprint,
      fingerprintMatches,
      checkpoints: { sent, same, lastSame, firstDiff },
      same: r.matches && fingerprintMatches !== false && firstDiff === null,
      mathsDiffer,
    },
  };
}
