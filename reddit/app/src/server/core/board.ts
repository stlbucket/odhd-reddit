import type { Course } from './run-check';
import { boardKey, runKey, type RunStore, type StoredRun } from './runs';
import { BOARD_PAGE, BOARD_TOP, courseTitles, SIM_VERSION, type Board, type BoardRow, type RunLog } from './sim';

/**
 * The day's board (reddit/docs/plan.md, M6): the best runs of a day and the asker's own place, read from what M5
 * stores (./runs.ts: the sorted set `day:{N}:pasture:board` and each player's run). Pasture only, the day only.
 *
 * It imports nothing from Devvit: the store is handed in, so tests/reddit-board.test.ts and the local preview run the
 * same code against a store in memory. The route that hands it Reddit's Redis is ../routes/board.ts.
 *
 * A run of no points is on no board (owner 2026-11-27): a bust, or a run closed with nothing. M5 still lists them in
 * the sorted set (nothing stored changes); they are left out here, on reading. A set's score is the points plus a
 * fraction under 1 for the time (`boardScore`), so the runs of no points are exactly the members under 1, and they
 * are the first of the set from the lowest: `zeros` counts them and every place is counted without them.
 *
 * Only `zRange` by rank from the lowest is asked of the store, never in reverse (not yet seen on Reddit's Redis): the
 * best are the last of the set, taken by their places from `zCard` and turned round here.
 */

/** A member counts for the board from here: at least one point. */
const LISTED = 1;

const at = (store: RunStore, key: string, start: number, stop: number) =>
  store.zRange(key, start, stop, { by: 'rank', reverse: false });

/** How many of the set's `n` members are runs of no points: they are its first. Found by halving, one member a look. */
async function zeros(store: RunStore, key: string, n: number): Promise<number> {
  let lo = 0;
  let hi = n; // the first member with points is in [lo, hi]
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const m = (await at(store, key, mid, mid))[0];
    if (m && m.score < LISTED) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

async function stored(store: RunStore, key: string): Promise<StoredRun | null> {
  const text = await store.get(key);
  if (!text) return null;
  try {
    return JSON.parse(text) as StoredRun;
  } catch {
    return null;
  }
}

/**
 * A board as it is read from a sorted set `key` whose members are user ids, each with its run at `runKeyOf`: the best
 * `top` runs (0: none of them, only the count and the asker's row) and the row of `userId` (undefined: not logged in).
 * The day's board and a library game's (./library.ts, plan M21) are read alike.
 */
export async function boardRead(
  store: RunStore,
  key: string,
  runKeyOf: (userId: string) => string,
  userId: string | undefined,
  title: (score: number) => string,
  top = BOARD_TOP
): Promise<Omit<Board, 'day'>> {
  const n = await store.zCard(key);
  const none = n > 0 ? await zeros(store, key, n) : 0;
  const of = n - none;
  const row = async (member: string, zscore: number, rank: number): Promise<BoardRow> => {
    const run = await stored(store, runKeyOf(member));
    const score = run?.summary?.score ?? Math.floor(zscore);
    return {
      rank,
      username: run?.username ?? '',
      title: title(score),
      score,
      ticks: run?.summary?.ticks ?? 0,
      verified: run?.verified === true,
      you: member === userId,
    };
  };
  const best = of > 0 && top > 0 ? (await at(store, key, Math.max(none, n - top), n - 1)).reverse() : [];
  const rows = await Promise.all(best.map((m, i) => row(m.member, m.score, i + 1)));
  let you = rows.find((r) => r.you) ?? null;
  if (!you && userId && of > 0) {
    const fromLowest = await store.zRank(key, userId);
    if (typeof fromLowest === 'number' && fromLowest >= none) {
      const mine = (await at(store, key, fromLowest, fromLowest))[0];
      if (mine?.member === userId) you = await row(userId, mine.score, n - fromLowest);
    }
  }
  return { of, top: rows, you };
}

/**
 * The log of the run at place `rank` of a board, to be watched (plan S2, owner 2026-11-28), or null: no such place,
 * the place is no longer `username`'s (the board moved since the asker read it), the run has no log, or its log is
 * of another version of the sim and would not play. A run closed mid-way is watched as far as its last checkpoint.
 */
export async function boardRunAt(
  store: RunStore,
  key: string,
  runKeyOf: (userId: string) => string,
  rank: unknown,
  username: unknown
): Promise<RunLog | null> {
  if (typeof rank !== 'number' || !Number.isInteger(rank) || rank < 1 || typeof username !== 'string') return null;
  const n = await store.zCard(key);
  if (rank > n) return null;
  const m = (await at(store, key, n - rank, n - rank))[0];
  if (!m || m.score < LISTED) return null;
  const run = await stored(store, runKeyOf(m.member));
  if (!run?.log || run.username !== username || run.state === 'started' || run.state === 'refused') return null;
  return run.log.simVersion === SIM_VERSION ? run.log : null;
}

/**
 * A run of the day's board, to be watched. A player whose own run of the day is still to play, or under way, is
 * given none: the day's course is the same for everyone, and the run comes first (as the library waits for it,
 * plan M10). A visitor who is not logged in has no run to play and may watch.
 */
export async function dayBoardRun(
  store: RunStore,
  day: number,
  userId: string | undefined,
  rank: unknown,
  username: unknown
): Promise<RunLog | null> {
  if (userId) {
    const own = await stored(store, runKey(day, userId));
    if (!own || own.state === 'started') return null;
  }
  return boardRunAt(store, boardKey(day), (member) => runKey(day, member), rank, username);
}

/**
 * The board of `day`: its best `top` runs, and the row of `userId` (undefined: not logged in). `title` names what a
 * score earns on the day's course (`titlesOf`).
 */
export async function boardOf(
  store: RunStore,
  day: number,
  userId: string | undefined,
  title: (score: number) => string,
  top = BOARD_TOP
): Promise<Board> {
  return { day, ...(await boardRead(store, boardKey(day), (member) => runKey(day, member), userId, title, top)) };
}

/**
 * How many of the best runs a board is asked for (`?top=`): a whole number from 1 to `BOARD_PAGE` (the board page's
 * 25; the trophy button's popup asks 10, `BOARD_FULL`), else the usual five.
 */
export function topAsked(asked: string | null | undefined): number {
  const n = Number(asked);
  return asked && Number.isInteger(n) && n >= 1 ? Math.min(n, BOARD_PAGE) : BOARD_TOP;
}

const titles = new Map<number, (score: number) => string>();

/** The titles of a day's course, as the page names them: the course is laid once a day asked for, and kept. */
export function titlesOf(day: number, course: Course): (score: number) => string {
  let t = titles.get(day);
  if (!t) {
    t = courseTitles('pasture', course.seed, true, course.sheep);
    if (titles.size > 8) titles.clear();
    titles.set(day, t);
  }
  return t;
}
