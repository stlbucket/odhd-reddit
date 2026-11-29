import { Hono } from 'hono';
import { context, redis } from '@devvit/web/server';
import { boardOf, dayBoardRun, titlesOf, topAsked } from '../core/board';
import { parseDaily, type Board, type Daily, type RunLog } from '../core/sim';

/**
 * GET /api/board (reddit/docs/plan.md, M6): the board of the post's own day, Pasture's: `{ board }`, the best five
 * runs and the asker's own row (../core/board.ts decides; the game's `Board`). `{ board: null }` for a post with no
 * day, or when it could not be read. A player who is not logged in gets the best rows and no row of their own.
 * One game, one day. `?top=10` asks for the best ten (the game's trophy button) and `?top=25` the board page's, the most there is (`topAsked`). Never logs a handle or a user id.
 */
export const board = new Hono();

/**
 * GET /api/board/run?rank=&name= (plan S2, owner 2026-11-28): the log of the run at that place of the post's day's
 * board, to be watched: `{ log }`, or `{ log: null }` (../core/board.ts `dayBoardRun` says when). `name` is the row's
 * username as the asker read it. Never logs a handle or a user id.
 */
board.get('/board/run', async (c) => {
  c.header('cache-control', 'no-store');
  try {
    let daily: Daily | null = null;
    try {
      daily = parseDaily(context.postData);
    } catch {
      /* outside a post */
    }
    if (!daily) return c.json<{ log: RunLog | null }>({ log: null });
    const rank = Number(c.req.query('rank'));
    const log = await dayBoardRun(redis, daily.day, context.userId, rank, c.req.query('name'));
    console.info(`[board] day ${daily.day}: the run at place ${rank} asked for, to watch: ${log ? `${log.ticks} ticks` : 'none given'}`);
    return c.json<{ log: RunLog | null }>({ log });
  } catch (error) {
    console.error(`[board] run failed: ${error instanceof Error ? error.message : String(error)}`);
    return c.json<{ log: RunLog | null }>({ log: null }, 500);
  }
});

board.get('/board', async (c) => {
  c.header('cache-control', 'no-store');
  try {
    let daily: Daily | null = null;
    try {
      daily = parseDaily(context.postData);
    } catch {
      /* outside a post */
    }
    if (!daily) return c.json<{ board: Board | null }>({ board: null });
    const answer = await boardOf(
      redis,
      daily.day,
      context.userId,
      titlesOf(daily.day, daily.pasture),
      topAsked(c.req.query('top'))
    );
    console.info(
      `[board] day ${daily.day}: ${answer.of} on the board, the asker ${answer.you ? `is place ${answer.you.rank}` : 'has no place'}`
    );
    return c.json<{ board: Board | null }>({ board: answer });
  } catch (error) {
    console.error(
      `[board] failed: ${error instanceof Error ? error.message : String(error)}`
    );
    return c.json<{ board: Board | null }>({ board: null }, 500);
  }
});
