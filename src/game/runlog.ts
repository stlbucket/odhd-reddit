import { isMode, type Mode } from './modes';
import { type Body, type CommandOpts, Session } from './session';

/**
 * The record of one run and how to play it again (reddit/docs/plan.md, M3). The sim is deterministic, so a run is
 * its mode, seed and field (and its flock, when the day's) plus every input that changed it, each with the tick of the run it landed on. `Session`
 * makes the record (`session.runLog()`); `replayRun` plays one on a fresh session and reads the score, which is how
 * the Reddit server checks a score it is sent. Pure and DOM-free: it runs in Node.
 */

/**
 * The version of the physics. A run only replays on the version that recorded it, so every log carries this number
 * and `replayRun` refuses any other.
 *
 * Bump it BY HAND whenever a change to the sim, the session or a mode's params makes a recorded run play out
 * differently. `runlog.test.ts` guards it: it replays the two recorded runs in `runlog.fixture.json` and compares
 * their fingerprints, and fails when they change. Then: bump this number and update the fixture
 * (`UPDATE_RUNLOG_FIXTURE=1 pnpm vitest run src/game/runlog.test.ts`).
 */
export const SIM_VERSION = 6;

/**
 * One input: `[tick, kind, …]`. `tick` counts from the run's start; an input lands before that tick is stepped.
 *   cmd        a command as the sim takes it: its verb and, when it has any, its options (`{ easy: true }`)
 *   nip        the heel nip (the ram's stand-off game)
 *   takeThese  0 these (the nearer flocklet), 1 those
 *   finish     the run ended as it stood (the F key)
 */
export type RunInput =
  | [tick: number, kind: 'cmd', verb: string, opts?: CommandOpts]
  | [tick: number, kind: 'takeThese', which: number]
  | [tick: number, kind: 'nip' | 'takeThis' | 'turn' | 'leaveIt' | 'getIn' | 'leaveThese' | 'finish'];

/** What a run came to: the client's claim in a log, the replay's own reading in a `Replay`. */
export interface RunResult {
  score: number;
  penned: number;
  finished: boolean;
  won: boolean;
  bust: boolean;
}

export interface RunLog {
  simVersion: number;
  mode: Mode;
  seed: number;
  /** Laid on the upright field (Reddit, a phone held upright). */
  upright: boolean;
  /**
   * The flock's size, when the course was laid with one that is not the game's own (the day's Pasture: daily.ts).
   * Left out otherwise, as in every log made before there were dailies.
   */
  sheep?: number;
  /** The run began on a new sim, as every run does (session.ts `reset`, `setMode`). False is a guard: a run begun on a sim that had played one does not replay. */
  fresh: boolean;
  /** The demo handler gave some of the commands. */
  demo: boolean;
  /** The params were changed by hand (dev drawer, sliders): such a run does not replay. */
  tuned: boolean;
  /** Ticks played since the run began. */
  ticks: number;
  inputs: RunInput[];
  claimed: RunResult;
}

export type Replay =
  | {
      ok: true;
      /** The score the replay itself reached: the one to trust. */
      result: RunResult;
      /** `result` is exactly what the log claimed. */
      matches: boolean;
      /** Where every sheep and the dog ended up (`Session.bodies()`). */
      bodies: Body[];
    }
  | { ok: false; reason: 'version' | 'not-fresh' | 'tuned' | 'mode'; message: string };

/**
 * Play a recorded run again on a fresh session: each input at its tick, `log.ticks` ticks in all.
 * Refused: a log of another `simVersion`, one that did not begin on a new sim, one played on changed params.
 * It checks nothing else about the log's shape (the server's own checks are M5): inputs out of order land late.
 * `watch` is called after every tick with the ticks played so far and the session, to read it, or to stop it by throwing (the server's time limit on a replay).
 */
export function replayRun(log: RunLog, watch?: (ticks: number, s: Session) => void): Replay {
  if (log.simVersion !== SIM_VERSION) {
    return { ok: false, reason: 'version', message: `recorded on sim version ${String(log.simVersion)}, this is version ${SIM_VERSION}` };
  }
  if (!isMode(log.mode)) return { ok: false, reason: 'mode', message: `no such game: ${String(log.mode)}` };
  if (!log.fresh) return { ok: false, reason: 'not-fresh', message: 'the run did not begin on a new sim' };
  if (log.tuned) return { ok: false, reason: 'tuned', message: 'the run was played on params changed by hand' };
  const s = new Session(log.mode, log.seed, log.upright, log.sheep);
  let next = 0;
  for (let t = 0; t < log.ticks; t++) {
    while (next < log.inputs.length && log.inputs[next]![0] <= t) s.applyInput(log.inputs[next++]!);
    s.runTicks(1);
    watch?.(t + 1, s);
  }
  while (next < log.inputs.length && log.inputs[next]![0] <= log.ticks) s.applyInput(log.inputs[next++]!); // given after the last tick played
  const result = s.runLog().claimed;
  const c = log.claimed;
  const matches = result.score === c.score && result.penned === c.penned && result.finished === c.finished && result.won === c.won && result.bust === c.bust;
  return { ok: true, result, matches, bodies: s.bodies() };
}

/**
 * The fingerprint of a replay that ran: where every sheep and the dog ended up and what the run came to, as 8 hex
 * digits (FNV-1a over their JSON). Two replays of one log that differ anywhere, by one bit of one position, differ
 * here. `runlog.fixture.json` holds it for the two recorded runs; the Reddit server returns it with a replay.
 */
export function replayFingerprint(r: Extract<Replay, { ok: true }>): string {
  return fingerprintOf(r.bodies, r.result);
}

/** `replayFingerprint` of any moment of a run: the bodies (`Session.bodies()`) and the result so far (`runLog().claimed`). */
export function fingerprintOf(bodies: Body[], result: RunResult): string {
  const text = JSON.stringify([bodies, result]);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16).padStart(8, '0');
}
