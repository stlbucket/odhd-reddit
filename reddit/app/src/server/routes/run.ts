import { Hono } from 'hono';
import { context, reddit, redis, scheduler, settings } from '@devvit/web/server';
import { DIAGNOSTICS_SETTING } from '../../shared/allow-list';
import {
  checkpointRun,
  finishRun,
  startRun,
  verifyOnRequest,
  type RunDeps,
} from '../core/runs';
import {
  MAX_LOG_BYTES,
  parseDaily,
  type Daily,
  type RunPlaced,
  type RunVerdict,
} from '../core/sim';

/**
 * The day's scored run, on Reddit (reddit/docs/plan.md, M5): ../core/runs.ts decides, this hands it Reddit's Redis
 * and scheduler and says who is asking.
 *
 *   POST /api/start       { day }            spends the player's one attempt: `{ scored }`
 *   POST /api/checkpoint  { day, log }       stores the run so far: `{ ok }`
 *   POST /api/run         { day, log }       the finished run: `{ scored, rank, of }` (the game's `RunPlaced`)
 *   POST /api/verify      { day, username }  replays one stored run, for a player on the diagnostics allow-list
 *
 * The day is the post's own (its post data, as GET /api/day reads it): a body that names another day is refused, so
 * an old post scores on its own day's board only. Who is asking is Reddit's to say (`context.userId`); a player who
 * is not logged in has no attempt and plays as practice. Never logs a handle or a user id.
 */
export const JOB_VERIFY = 'verify';

export const runDeps: RunDeps = {
  store: redis,
  schedule: async (day, userId) => {
    await scheduler.runJob({ name: JOB_VERIFY, data: { day, userId }, runAt: new Date() });
  },
  now: () => Date.now(),
};

export const run = new Hono();

type Asked =
  | { ok: true; daily: Daily; body: { day?: unknown; log?: unknown; username?: unknown } }
  | { ok: false; reason: string };

/** The post's day and the request's body, when the body is JSON of a fair size that names that day. */
async function asked(text: string): Promise<Asked> {
  if (text.length > MAX_LOG_BYTES) return { ok: false, reason: 'too-big' };
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'bad-request' };
  }
  if (typeof body !== 'object' || body === null) return { ok: false, reason: 'bad-request' };
  let daily: Daily | null = null;
  try {
    daily = parseDaily(context.postData);
  } catch {
    /* outside a post */
  }
  if (!daily) return { ok: false, reason: 'no-day' };
  if ((body as { day?: unknown }).day !== daily.day) return { ok: false, reason: 'day' };
  return { ok: true, daily, body };
}

const failed = (what: string, error: unknown): void =>
  console.error(`[run] ${what} failed: ${error instanceof Error ? error.message : String(error)}`);

run.post('/start', async (c) => {
  c.header('cache-control', 'no-store');
  try {
    const a = await asked(await c.req.text());
    if (!a.ok) return c.json({ scored: false, reason: a.reason });
    const userId = context.userId;
    const username = userId ? await reddit.getCurrentUsername() : undefined;
    if (!userId || !username) return c.json({ scored: false, reason: 'logged-out' });
    return c.json(await startRun(runDeps, a.daily.day, userId, username));
  } catch (error) {
    failed('start', error);
    return c.json({ scored: false, reason: 'error' }, 500);
  }
});

run.post('/checkpoint', async (c) => {
  c.header('cache-control', 'no-store');
  try {
    const a = await asked(await c.req.text());
    if (!a.ok) return c.json({ ok: false, reason: a.reason });
    if (!context.userId) return c.json({ ok: false, reason: 'logged-out' });
    return c.json(
      await checkpointRun(runDeps, a.daily.day, a.daily.pasture, context.userId, a.body.log)
    );
  } catch (error) {
    failed('checkpoint', error);
    return c.json({ ok: false, reason: 'error' }, 500);
  }
});

run.post('/run', async (c) => {
  c.header('cache-control', 'no-store');
  try {
    const a = await asked(await c.req.text());
    if (!a.ok) return c.json<RunPlaced>({ scored: false, reason: a.reason });
    if (!context.userId) return c.json<RunPlaced>({ scored: false, reason: 'logged-out' });
    return c.json<RunPlaced>(
      await finishRun(runDeps, a.daily.day, a.daily.pasture, context.userId, a.body.log)
    );
  } catch (error) {
    failed('run', error);
    return c.json<RunPlaced>({ scored: false, reason: 'error' }, 500);
  }
});

run.post('/verify', async (c) => {
  c.header('cache-control', 'no-store');
  try {
    const body = (await c.req.json()) as { day?: unknown; username?: unknown } | null;
    const [list, username] = await Promise.all([
      settings.get(DIAGNOSTICS_SETTING),
      reddit.getCurrentUsername(),
    ]);
    return c.json<RunVerdict>(
      await verifyOnRequest(
        runDeps,
        list,
        { userId: context.userId, username },
        body?.day,
        body?.username
      )
    );
  } catch (error) {
    failed('verify', error);
    return c.json<RunVerdict>(
      { ok: false, reason: 'error', message: 'the server could not replay it' },
      500
    );
  }
});
