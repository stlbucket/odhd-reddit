import { Hono } from 'hono';
import { ensureTodaysPost } from '../core/post';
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
