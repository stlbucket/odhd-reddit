import { Hono } from 'hono';
import { ensureTodaysPost } from '../core/post';
import { verifyLibRun } from '../core/library';
import { verifyRun } from '../core/runs';
import { libDeps } from './library';
import { runDeps } from './run';
import { said } from './triggers';

/**
 * POST /internal/scheduler/daily (reddit/docs/plan.md, M2): the task `daily` of devvit.json, every day at 13:00 UTC.
 * It makes the day's post unless the day has one. An error answers 500 and is logged; the next day's run is its own.
 */
export const scheduler = new Hono();

scheduler.post('/daily', async (c) => {
  try {
    const r = await ensureTodaysPost('scheduler');
    return c.json({ status: 'success', message: said(r) }, 200);
  } catch (error) {
    console.error(`[day] scheduler: the day's post was not made: ${error}`);
    return c.json({ status: 'error', message: 'Failed to create post' }, 500);
  }
});

/**
 * POST /internal/scheduler/verify (M5): the task `verify` of devvit.json, a one-off job asked for when a run lands
 * among the day's leaders (../core/runs.ts) or a library game's (../core/library.ts, M21). It replays that run from its stored log, inside the replay's time limit.
 */
scheduler.post('/verify', async (c) => {
  try {
    const { data } = (await c.req.json()) as {
      data?: { day?: unknown; game?: unknown; userId?: unknown };
    };
    // a library game's run (M21) is named by its game, the day's by its day
    if (typeof data?.game === 'string' && typeof data.userId === 'string') {
      const v = await verifyLibRun(libDeps, data.game, data.userId);
      return c.json({ status: 'success', message: v.ok ? v.outcome : v.reason }, 200);
    }
    if (typeof data?.day !== 'number' || typeof data.userId !== 'string') {
      return c.json({ status: 'error', message: 'no run was named' }, 400);
    }
    const v = await verifyRun(runDeps, data.day, data.userId);
    return c.json(
      { status: 'success', message: v.ok ? v.outcome : v.reason },
      200
    );
  } catch (error) {
    console.error(`[verify] the leader's replay failed: ${error}`);
    return c.json({ status: 'error', message: 'Failed to replay' }, 500);
  }
});
