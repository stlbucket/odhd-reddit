import { Hono } from 'hono';
import type { TriggerResponse } from '@devvit/web/shared';
import { ensureTodaysPost } from '../core/post';
import type { DailyPostResult } from '../core/daily-post';

/** What a trigger or the scheduler is told: one line, also the log's. */
export const said = (r: DailyPostResult): string =>
  r.kind === 'made'
    ? `post ${r.postId} made for day ${r.daily.day}`
    : r.kind === 'already'
      ? `day ${r.daily.day} has its post already, ${r.postId}`
      : `day ${r.daily.day}'s post is being made by another request`;

/** Installing the app makes the day's post, if the day has none (reddit/docs/plan.md, M2). */
export const triggers = new Hono();

triggers.post('/on-app-install', async (c) => {
  try {
    const r = await ensureTodaysPost('install');
    return c.json<TriggerResponse>(
      { status: 'success', message: said(r) },
      200
    );
  } catch (error) {
    console.error(`[day] install: the day's post was not made: ${error}`);
    return c.json<TriggerResponse>(
      { status: 'error', message: 'Failed to create post' },
      400
    );
  }
});
