import { Hono } from 'hono';
import { context, redis } from '@devvit/web/server';
import { newestDay, streakOf } from '../core/streak';
import { dayNumber, type Streak } from '../core/sim';

/**
 * GET /api/streak (reddit/docs/plan.md, M11): the asking player's streak, Pasture's: `{ streak: { current, best,
 * today } }` (../core/streak.ts decides; the game's `Streak`). It is counted up to the newest day that has a post,
 * whichever post asks, so an old post answers the same as today's. `{ streak: null }` for a player who is not logged
 * in, or when it could not be read. It takes no parameters. Never logs a handle or a user id.
 */
export const streak = new Hono();

streak.get('/streak', async (c) => {
  c.header('cache-control', 'no-store');
  try {
    const userId = context.userId;
    if (!userId) return c.json<{ streak: Streak | null }>({ streak: null });
    const newest = await newestDay(redis, dayNumber(new Date()));
    const answer = await streakOf(redis, userId, newest);
    console.info(
      `[streak] asked on day ${newest}: ${answer.current} in a row, best ${answer.best}, ${answer.today ? 'the day counts' : 'the day does not count yet'}`
    );
    return c.json<{ streak: Streak | null }>({ streak: answer });
  } catch (error) {
    console.error(
      `[streak] failed: ${error instanceof Error ? error.message : String(error)}`
    );
    return c.json<{ streak: Streak | null }>({ streak: null }, 500);
  }
});
