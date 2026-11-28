import { Hono } from 'hono';
import { context, reddit, redis } from '@devvit/web/server';
import { join as joinNow, mayJoin, type JoinAnswer } from '../core/join';

/**
 * Join the community (reddit/docs/plan.md, M13; ../core/join.ts decides).
 *
 * GET /api/subscribe: `{ offer: boolean }`, whether the result's `join the community` button is offered to the asker:
 * not to a visitor who is not logged in, not to a player who pressed it before, not when it could not be read, and
 * to nobody while Reddit has not granted the permission (`SUBSCRIBE_GRANTED`).
 * POST /api/subscribe: subscribes the asker to this subreddit, as themselves (`SUBSCRIBE_TO_SUBREDDIT` in
 * devvit.json), and remembers the press. `{ ok: true }`, or `{ ok: false, reason }` (`logged-out`, `reddit`, `error`).
 * Neither takes parameters. Never logs a handle or a user id.
 */
export const join = new Hono();

/**
 * Has Reddit granted this app `SUBSCRIBE_TO_SUBREDDIT`? No (seen 2026-11-28, on the dev subreddit and on
 * r/AFlockToTalkAbout, version 0.0.72): every subscribe is refused with `permission not granted for
 * [SUBSCRIBE_TO_SUBREDDIT]`, for the app's owner too. The app is uploaded and not published (the contest's rule,
 * reddit/docs/contest.md), and nothing in devvit.json grants it. While it is no, the button is offered to nobody:
 * a button that can only fail is worse than none. Set to true when a subscribe has been seen to work on Reddit.
 */
const SUBSCRIBE_GRANTED: boolean = false;

type JoinReply = JoinAnswer | { ok: false; reason: 'error' };

join.get('/subscribe', async (c) => {
  c.header('cache-control', 'no-store');
  try {
    const offer = SUBSCRIBE_GRANTED && (await mayJoin(redis, context.userId));
    console.info(`[join] asked: ${offer ? 'offered' : 'not offered'}`);
    return c.json<{ offer: boolean }>({ offer });
  } catch (error) {
    console.error(`[join] reading failed: ${error instanceof Error ? error.message : String(error)}`);
    return c.json<{ offer: boolean }>({ offer: false }, 500);
  }
});

join.post('/subscribe', async (c) => {
  c.header('cache-control', 'no-store');
  try {
    const answer = await joinNow(redis, context.userId, async () => {
      try {
        await reddit.subscribeToCurrentSubreddit();
      } catch (error) {
        console.error(`[join] Reddit refused: ${error instanceof Error ? error.message : String(error)}`);
        throw error;
      }
    });
    console.info(answer.ok ? '[join] joined' : `[join] not joined: ${answer.reason}`);
    return c.json<JoinReply>(answer, answer.ok || answer.reason === 'logged-out' ? 200 : 502);
  } catch (error) {
    console.error(`[join] failed: ${error instanceof Error ? error.message : String(error)}`);
    return c.json<JoinReply>({ ok: false, reason: 'error' }, 500);
  }
});
