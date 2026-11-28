import { Hono } from 'hono';
import { context } from '@devvit/web/server';
import { dayRun } from '../core/runs';
import type { DayRun } from '../core/sim';
import { runDeps } from './run';
import { dayAnswer, type DayAnswer } from '../core/day';

/**
 * GET /api/day (reddit/docs/plan.md, M1): which day this post is, and its course. The answer is read from the post's
 * own data, written when the post was made (../core/post.ts), so everyone who opens a post gets the same course and
 * no device's clock is asked. A post with no day answers `{ daily: null }`, and the game then plays as it did before.
 * Since M5 the answer also says whether the player's one scored attempt at that day is `unused` or `spent` (`run`;
 * ../core/runs.ts `dayRun`, which also counts a run that was closed mid-way as it stood). A visitor who is not logged
 * in is told so, `run: { state: 'logged-out' }` (M14).
 */
export const day = new Hono();

day.get('/day', async (c) => {
  let answer: DayAnswer = { daily: null };
  let run: DayRun | null = null;
  try {
    answer = dayAnswer(context.postData);
    console.info(
      answer.daily
        ? `[day] post ${context.postId ?? '?'} asked: day ${answer.daily.day}`
        : `[day] post ${context.postId ?? '?'} asked: it carries no day`
    );
  } catch (error) {
    console.warn(
      `[day] the post's data could not be read, so there is no daily: ${error instanceof Error ? error.message : String(error)}`
    );
  }
  // the player's one scored attempt at the day (M5): unused or spent; `logged-out` for a visitor who is not logged
  // in (M14). null: it could not be read
  if (answer.daily) {
    try {
      run = await dayRun(
        runDeps,
        answer.daily.day,
        answer.daily.pasture,
        context.userId
      );
    } catch (error) {
      console.warn(
        `[day] the player's run could not be read: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }
  c.header('cache-control', 'no-store');
  return c.json<DayAnswer & { run: DayRun | null }>({ ...answer, run });
});
