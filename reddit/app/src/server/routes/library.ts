import { Hono } from 'hono';
import { context, reddit, redis, scheduler } from '@devvit/web/server';
import { topAsked } from '../core/board';
import { libBoard, libBoardRun, libCheckpoint, libFinish, libStandings, libStart, type LibDeps } from '../core/library';
import { LIB_GAMES } from '../core/library-games';
import { LIBRARY_TOP, MAX_LOG_BYTES, type LibraryBoard, type LibraryStandings, type RunLog, type RunPlaced } from '../core/sim';
import { JOB_VERIFY } from './run';

/**
 * The library's boards, on Reddit (reddit/docs/plan.md, M21): ../core/library.ts decides, this hands it Reddit's
 * Redis and scheduler and says who is asking.
 *
 *   GET  /api/library                 the asker's standing on every game: `{ standings }`; `?fresh=1` from a page
 *                                     that has only just loaded, which settles a run closed mid-way
 *   GET  /api/library/board?game=     one game's board: `{ board }`, its best ten and the asker's own row (`?top=`)
 *   GET  /api/library/board/run?game=&rank=&name=   the log of the run at that place, to be watched (S2): `{ log }`
 *   POST /api/library/start       { game }       spends today's scored run on that game: `{ scored }`
 *   POST /api/library/checkpoint  { game, log }  stores the run so far: `{ ok }`
 *   POST /api/library/run         { game, log }  the finished run: `{ scored, rank, of }` (the game's `RunPlaced`)
 *
 * The day is the server's own UTC day, not a post's: the library is the same from every post. Who is asking is
 * Reddit's to say (`context.userId`); a visitor who is not logged in has no scored run. Never logs a handle or a user id.
 */
export const libDeps: LibDeps = {
  store: redis,
  games: LIB_GAMES,
  schedule: async (game, userId) => {
    await scheduler.runJob({ name: JOB_VERIFY, data: { game, userId }, runAt: new Date() });
  },
  now: () => Date.now(),
};

export const library = new Hono();

const failed = (what: string, error: unknown): void =>
  console.error(`[library] ${what} failed: ${error instanceof Error ? error.message : String(error)}`);

/** The request's body, when it is JSON of a fair size. */
function asked(text: string): { game?: unknown; log?: unknown } | null {
  if (text.length > MAX_LOG_BYTES) return null;
  try {
    const body: unknown = JSON.parse(text);
    return typeof body === 'object' && body !== null ? body : null;
  } catch {
    return null;
  }
}

library.get('/library', async (c) => {
  c.header('cache-control', 'no-store');
  try {
    const standings = await libStandings(libDeps, context.userId, c.req.query('fresh') === '1');
    console.info(`[library] standings asked: ${Object.keys(standings.games).length} games${standings.loggedOut ? ', not logged in' : ''}`);
    return c.json<{ standings: LibraryStandings | null }>({ standings });
  } catch (error) {
    failed('standings', error);
    return c.json<{ standings: LibraryStandings | null }>({ standings: null }, 500);
  }
});

library.get('/library/board/run', async (c) => {
  c.header('cache-control', 'no-store');
  try {
    const rank = Number(c.req.query('rank'));
    const log = await libBoardRun(libDeps, c.req.query('game'), rank, c.req.query('name'));
    console.info(`[library] the run at place ${rank} asked for, to watch: ${log ? `${log.ticks} ticks` : 'none given'}`);
    return c.json<{ log: RunLog | null }>({ log });
  } catch (error) {
    failed('board run', error);
    return c.json<{ log: RunLog | null }>({ log: null }, 500);
  }
});

library.get('/library/board', async (c) => {
  c.header('cache-control', 'no-store');
  try {
    const top = c.req.query('top');
    const board = await libBoard(libDeps, c.req.query('game'), context.userId, top ? topAsked(top) : LIBRARY_TOP);
    if (board) console.info(`[library] ${board.game}: ${board.of} on the board, the asker ${board.you ? `is place ${board.you.rank}` : 'has no place'}`);
    return c.json<{ board: LibraryBoard | null }>({ board });
  } catch (error) {
    failed('board', error);
    return c.json<{ board: LibraryBoard | null }>({ board: null }, 500);
  }
});

library.post('/library/start', async (c) => {
  c.header('cache-control', 'no-store');
  try {
    const body = asked(await c.req.text());
    if (!body) return c.json({ scored: false, reason: 'bad-request' });
    const userId = context.userId;
    const username = userId ? await reddit.getCurrentUsername() : undefined;
    if (!userId || !username) return c.json({ scored: false, reason: 'logged-out' });
    return c.json(await libStart(libDeps, body.game, userId, username));
  } catch (error) {
    failed('start', error);
    return c.json({ scored: false, reason: 'error' }, 500);
  }
});

library.post('/library/checkpoint', async (c) => {
  c.header('cache-control', 'no-store');
  try {
    const body = asked(await c.req.text());
    if (!body) return c.json({ ok: false, reason: 'bad-request' });
    if (!context.userId) return c.json({ ok: false, reason: 'logged-out' });
    return c.json(await libCheckpoint(libDeps, body.game, context.userId, body.log));
  } catch (error) {
    failed('checkpoint', error);
    return c.json({ ok: false, reason: 'error' }, 500);
  }
});

library.post('/library/run', async (c) => {
  c.header('cache-control', 'no-store');
  try {
    const body = asked(await c.req.text());
    if (!body) return c.json<RunPlaced>({ scored: false, reason: 'bad-request' });
    if (!context.userId) return c.json<RunPlaced>({ scored: false, reason: 'logged-out' });
    return c.json<RunPlaced>(await libFinish(libDeps, body.game, context.userId, body.log));
  } catch (error) {
    failed('run', error);
    return c.json<RunPlaced>({ scored: false, reason: 'error' }, 500);
  }
});
