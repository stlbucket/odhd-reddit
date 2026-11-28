import { dayMetaKey } from './day';
import type { Streak } from './sim';

/**
 * A player's streak (reddit/docs/plan.md, M11; Q14): how many days in a row their run of the day was on the day's
 * board. One per game, and Pasture is the only daily game.
 *
 * What counts (owner 2026-11-27):
 * - A day counts when the player's run of it has points, which is exactly when it is on the day's board (M6). A bust,
 *   or a run that came to nothing, does not count and breaks the streak. A run closed mid-way counts as it stood at
 *   its last checkpoint (Q4a), so it counts if that had points.
 * - Only the newest day's post can count, never an old one (section 6): Day N counts while no post of Day N+1 has been
 *   made. That is asked when the run begins (`isNewest`, kept on the stored run by ./runs.ts), so a run begun in time
 *   counts whenever it comes to be listed, and a day long past can never be filled in.
 * - The day is the post's own, never a device's clock.
 *
 * Kept as one Redis key a player, `streak:pasture:{userId}`: a bitfield, bit N set for Day #N. It never expires (ten
 * years of days is under 500 bytes). The best streak is counted from the bits when asked, not stored.
 *
 * It imports nothing from Devvit: the store is handed in, so tests/reddit-streak.test.ts and the local preview run
 * the same code against a store in memory. The route that hands it Reddit's Redis is ../routes/streak.ts.
 */

/** The part of Redis this needs (Devvit's client has these). */
export interface StreakStore {
  hGet(key: string, field: string): Promise<string | undefined | null>;
  /** Redis's BITFIELD: `'set', 'u1', offset, value` and `'get', 'u32', offset`, any number of them; one answer each. */
  bitfield(key: string, ...cmds: (string | number)[]): Promise<number[]>;
}

export const streakKey = (userId: string): string => `streak:pasture:${userId}`;

/** A run counts for the streak from this many points: the same line as the board's (./board.ts). */
export const STREAK_POINTS = 1;

const hasPost = async (store: StreakStore, day: number): Promise<boolean> =>
  Boolean(await store.hGet(dayMetaKey(day), 'postId'));

/** Is `day` the newest day's post: has no post of the day after been made (M2 writes `day:{N}:meta` `postId`)? */
export async function isNewest(store: StreakStore, day: number): Promise<boolean> {
  return !(await hasPost(store, day + 1));
}

/**
 * The newest day that has a post, by the server's clock: `today` (the UTC day of now) if its post is made, else the
 * nearest day before it that has one, looking back a week. With none found it is the day before `today`: the hours
 * before the first post.
 */
export async function newestDay(store: StreakStore, today: number): Promise<number> {
  for (let day = today; day > today - 7 && day >= 1; day--) {
    if (await hasPost(store, day)) return day;
  }
  return today - 1;
}

/** Mark `day` as counting for the player's streak, or as not counting (a replay took the points away). */
export async function markDay(
  store: StreakStore,
  userId: string,
  day: number,
  counts: boolean
): Promise<void> {
  if (!Number.isInteger(day) || day < 0) return;
  await store.bitfield(streakKey(userId), 'set', 'u1', day, counts ? 1 : 0);
}

const CHUNK = 32;

/** Which days up to `upTo` count for the player: `days[N]` for Day #N. */
async function daysOf(store: StreakStore, userId: string, upTo: number): Promise<boolean[]> {
  const chunks = Math.floor(upTo / CHUNK) + 1;
  const cmds: (string | number)[] = [];
  for (let c = 0; c < chunks; c++) cmds.push('get', 'u32', c * CHUNK);
  const words = await store.bitfield(streakKey(userId), ...cmds);
  const days: boolean[] = [];
  for (let day = 0; day <= upTo; day++) {
    // a bitfield's bit 0 is the highest bit of its first byte
    const word = words[Math.floor(day / CHUNK)] ?? 0;
    days.push(Math.floor(word / 2 ** (CHUNK - 1 - (day % CHUNK))) % 2 === 1);
  }
  return days;
}

/**
 * The player's streak as it stands on `newest`, the newest day that has a post (`newestDay`). `current` ends on that
 * day when it counts; while it is still to be played the streak that ended the day before is alive. `best` is the
 * longest there has been.
 */
export async function streakOf(
  store: StreakStore,
  userId: string,
  newest: number
): Promise<Streak> {
  if (newest < 1) return { current: 0, best: 0, today: false };
  const days = await daysOf(store, userId, newest);
  let best = 0;
  let run = 0;
  for (let day = 1; day <= newest; day++) {
    run = days[day] ? run + 1 : 0;
    if (run > best) best = run;
  }
  const today = days[newest] === true;
  let current = 0;
  for (let day = today ? newest : newest - 1; day >= 1 && days[day]; day--) current++;
  return { current, best, today };
}
