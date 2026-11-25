import { Hono } from 'hono';
import {
  replayFingerprint,
  replayRun,
  SIM_VERSION,
  type RunLog,
  type RunResult,
} from '../core/sim';

/**
 * THROWAWAY (reddit/docs/plan.md, M4 and Spike B): M5 deletes this file when /api/run arrives.
 *
 * POST /api/spike/replay takes a run log (`session.runLog()` in the game), replays it on the server's own copy of
 * the sim, and logs and returns the score the log claims beside the score the replay reached. It stores nothing and
 * checks nothing about who is asking. It imports nothing from Devvit, so tools/test-replay.mjs can call it in Node.
 */

/** The longest log replayed: about five and a half minutes of play. A longer one is refused before any replay. */
export const MAX_REPLAY_TICKS = 20_000;

export type ReplayResponse =
  | {
      ok: true;
      simVersion: number;
      /** What the log says the run came to. */
      claimed: RunResult;
      /** What the replay itself reached. */
      replayed: RunResult;
      matches: boolean;
      /** How long the replay took on the server. */
      ms: number;
      /** `replayFingerprint`: the final positions and the result, as 8 hex digits. */
      fingerprint: string;
    }
  | {
      ok: false;
      reason:
        'bad-log' | 'too-long' | 'version' | 'not-fresh' | 'tuned' | 'mode';
      message: string;
    };

export const spike = new Hono();

spike.post('/replay', async (c) => {
  const refuse = (
    reason: Extract<ReplayResponse, { ok: false }>['reason'],
    message: string
  ) => {
    console.info(`[replay] refused (${reason}): ${message}`);
    return c.json<ReplayResponse>({ ok: false, reason, message }, 400);
  };

  let log: RunLog;
  try {
    log = await c.req.json<RunLog>();
  } catch {
    return refuse('bad-log', 'the body is not JSON');
  }
  if (
    typeof log !== 'object' ||
    log === null ||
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
  let r: ReturnType<typeof replayRun>;
  try {
    r = replayRun(log);
  } catch (error) {
    return refuse(
      'bad-log',
      `the replay threw: ${error instanceof Error ? error.message : String(error)}`
    );
  }
  const ms = Math.round(performance.now() - began);
  if (!r.ok) return refuse(r.reason, r.message);

  console.info(
    `[replay] ${log.mode} seed ${log.seed} ticks ${log.ticks}: claimed ${log.claimed.score}, replayed ${r.result.score}, ${r.matches ? 'match' : 'MISMATCH'}, ${ms} ms`
  );
  return c.json<ReplayResponse>({
    ok: true,
    simVersion: SIM_VERSION,
    claimed: log.claimed,
    replayed: r.result,
    matches: r.matches,
    ms,
    fingerprint: replayFingerprint(r),
  });
});
