import { Hono } from 'hono';
import { context } from '@devvit/web/server';
import { dayAnswer, type DayAnswer } from '../core/day';

/**
 * GET /api/day (reddit/docs/plan.md, M1): which day this post is, and its course. The answer is read from the post's
 * own data, written when the post was made (../core/post.ts), so everyone who opens a post gets the same course and
 * no device's clock is asked. A post with no day answers `{ daily: null }`, and the game then plays as it did before.
 */
export const day = new Hono();

day.get('/day', (c) => {
  let answer: DayAnswer = { daily: null };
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
  c.header('cache-control', 'no-store');
  return c.json<DayAnswer>(answer);
});
