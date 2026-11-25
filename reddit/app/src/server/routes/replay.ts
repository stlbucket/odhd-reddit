import { Hono } from 'hono';
import {
  judgeRun,
  SIM_VERSION,
  type RunLog,
  type SpikeBody,
  type SpikeVerdict,
} from '../core/sim';

/**
 * THROWAWAY (reddit/docs/plan.md, M4 and Spike B): M5 deletes this file when /api/run arrives.
 *
 * POST /api/spike/replay takes a run as the game hands it over when it ends (`SpikeBody`: the run log, the
 * fingerprint the sender took of its own live game, and its checkpoints), or a bare run log. It replays the log on
 * the server's own copy of the sim, and logs and returns what the sender claims beside what the replay reached: the
 * result, the final fingerprint, the first checkpoint at which the two differ, and which maths functions the two
 * engines round differently (the sim's own, from stdlib, which must be alike; and the engine's, which are not). A
 * replay that would pass `REPLAY_BUDGET_MS` stops and answers for the checkpoints it reached. It stores nothing and checks
 * nothing about who is asking. It imports nothing from Devvit, so tools/test-replay.mjs can call it in Node.
 */

/** The longest log replayed: about five and a half minutes of play. A longer one is refused before any replay. */
export const MAX_REPLAY_TICKS = 20_000;

/**
 * The longest a replay may take. Devvit ends a request at 30 s, and the sender would then get no answer at all: the
 * replay stops here instead and answers with how far it got and whether every checkpoint up to there was the same.
 * 26 s, raised from 20 s on 2026-11-25 (Kevin): at the 1.24 ms a tick measured on Reddit's server for 80 sheep, 20 s
 * fell 290 ticks short of a Pasture run played to par (285 s), and 26 s covers `MAX_REPLAY_TICKS` (about 24.8 s).
 */
export const REPLAY_BUDGET_MS = 26_000;

export type ReplayResponse =
  | ({
      ok: true;
      simVersion: number;
      /** How long the replay took on the server. */
      ms: number;
    } & SpikeVerdict)
  | {
      ok: false;
      reason:
        'bad-log' | 'too-long' | 'version' | 'not-fresh' | 'tuned' | 'mode';
      message: string;
    };

export const spike = new Hono();

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null;

spike.post('/replay', async (c) => {
  // which browser engine sent it: the point of the spike. Kept to one plain line of the log.
  const ua = (c.req.header('user-agent') ?? 'none')
    .replace(/[^\x20-\x7e]|"/g, ' ')
    .slice(0, 200);
  const refuse = (
    reason: Extract<ReplayResponse, { ok: false }>['reason'],
    message: string
  ) => {
    console.info(`[replay] refused (${reason}): ${message}; ua "${ua}"`);
    return c.json<ReplayResponse>({ ok: false, reason, message }, 400);
  };

  let posted: unknown;
  try {
    posted = await c.req.json();
  } catch {
    return refuse('bad-log', 'the body is not JSON');
  }
  // a run as the game sends it, or a bare run log
  const body = (
    isObject(posted) && isObject(posted.log) ? posted : { log: posted }
  ) as SpikeBody;
  const log: RunLog = body.log;
  if (
    !isObject(log) ||
    !Array.isArray(log.inputs) ||
    typeof log.claimed !== 'object' ||
    log.claimed === null
  ) {
    return refuse('bad-log', 'the body is not a run log');
  }
  if (!Number.isInteger(log.ticks) || log.ticks < 0) {
    return refuse('bad-log', 'ticks is not a whole number');
  }
  if (log.ticks > MAX_REPLAY_TICKS) {
    return refuse(
      'too-long',
      `${log.ticks} ticks is over the limit of ${MAX_REPLAY_TICKS}`
    );
  }

  const began = performance.now();
  let r: ReturnType<typeof judgeRun>;
  try {
    r = judgeRun(body, REPLAY_BUDGET_MS);
  } catch (error) {
    return refuse(
      'bad-log',
      `the replay threw: ${error instanceof Error ? error.message : String(error)}`
    );
  }
  const ms = Math.round(performance.now() - began);
  if (!r.ok) return refuse(r.reason, r.message);

  const v = r.verdict;
  const word = (same: boolean | null) =>
    same === null ? 'not compared' : same ? 'match' : 'MISMATCH';
  const maths = (differ: string[] | null) =>
    differ === null
      ? 'not compared'
      : differ.length
        ? `differ in ${differ.join(', ')}`
        : 'alike';
  const cp = v.checkpoints;
  console.info(
    `[replay] ${log.mode} seed ${log.seed}${log.upright ? ' upright' : ''} sheep ${v.sheep} ticks ${log.ticks} inputs ${log.inputs.length}: ` +
      (v.gaveUp
        ? `GAVE UP after ${ms} ms at tick ${v.ticksReplayed}; `
        : `claimed ${log.claimed.score}, replayed ${v.replayed?.score}, ${word(v.matches)}; ` +
          `penned claimed ${log.claimed.penned}, replayed ${v.replayed?.penned}; ` +
          `fingerprint claimed ${v.claimedFingerprint ?? 'none'}, replayed ${v.fingerprint}, ${word(v.fingerprintMatches)}; `) +
      `checkpoints ${cp.same} of ${cp.sent} same` +
      (cp.firstDiff === null
        ? ''
        : `, part after tick ${cp.lastSame ?? 0}, by tick ${cp.firstDiff}`) +
      `; ${v.same ? (v.gaveUp ? 'SAME SO FAR' : 'SAME') : 'DIFFERENT'}; ` +
      `sim maths ${maths(v.mathsDiffer)}; engine maths ${maths(v.engineMathsDiffer)}; ` +
      `${ms} ms, ${(ms / Math.max(1, v.ticksReplayed)).toFixed(3)} ms a tick; ua "${ua}"`
  );
  if (v.matches === false) {
    console.info(
      `[replay] results: claimed ${JSON.stringify(log.claimed)}, replayed ${JSON.stringify(v.replayed)}`
    );
  }
  return c.json<ReplayResponse>({ ok: true, simVersion: SIM_VERSION, ms, ...v });
});
