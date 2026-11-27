import { Rng, seedFrom } from '../core/rng';

/**
 * The daily course (reddit/docs/plan.md, section 6 and M1): which day it is, and the course every player gets on it.
 * Pure: a date goes in, nothing here reads a clock, so the server (which has the one clock that counts) and a test
 * get the same answer. The Reddit server writes `dailyCourse(day)` into the day's post; the game is handed it by its
 * host (src/ui/host.ts `daily`) and never works a day out for itself.
 *
 * Once a day has been posted its seed and flock must never change: players have scores on that course. So the hash
 * below, its text and the flock's range are frozen from Day 1; `daily.test.ts` pins known values.
 */

/** Day 1, a UTC date (owner 2026-11-27). The day changes at 00:00 UTC. */
export const DAY_ONE = '2026-11-27';

/**
 * The games that are a daily. Only Pasture for now (owner 2026-11-27); Competition may join later: add it here, and to
 * `Daily`, `dailyCourse` and `parseDaily`.
 */
export const DAILY_GAMES = ['pasture'] as const;
export type DailyGame = (typeof DAILY_GAMES)[number];
/** Any game a seed can be asked for: the dailies, and Competition, which is not one yet. */
export type SeededGame = DailyGame | 'competition';

/** Pasture's flock on a day: any whole number in this range (owner 2026-11-27; it was 30 to 80). */
export const FLOCK_MIN = 50;
export const FLOCK_MAX = 80;

/** A day's course, as it is written into the post's data. (A type, not an interface: it is handed over as plain JSON.) */
export type Daily = {
  /** Day 1 is `DAY_ONE`. A date before it has day 0 or less, and a course like any other. */
  day: number;
  pasture: { seed: number; sheep: number };
};

const DAY_MS = 86_400_000;
const DAY_ONE_MS = Date.parse(`${DAY_ONE}T00:00:00Z`);

/** The day number of a moment: whole UTC days since `DAY_ONE`, counted from 1. */
export function dayNumber(at: Date): number {
  return Math.floor((at.getTime() - DAY_ONE_MS) / DAY_MS) + 1;
}

/** The UTC date of a day number, `YYYY-MM-DD`. */
export function dayDate(day: number): string {
  return new Date(DAY_ONE_MS + (day - 1) * DAY_MS).toISOString().slice(0, 10);
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * How a day is named to players: `Day #4 · Mon 30 Nov`, its number and its UTC date, written out here and not by the
 * engine's locale code. The same words as the post's title and the splash (reddit/app/src/shared/day-label.ts, which
 * may not load the game's code; tests/reddit-splash.test.ts holds the two together).
 */
export function dayLabel(day: number): string {
  const at = new Date(DAY_ONE_MS + (day - 1) * DAY_MS);
  return `Day #${day} · ${WEEKDAYS[at.getUTCDay()]} ${at.getUTCDate()} ${MONTHS[at.getUTCMonth()]}`;
}

/** A game's seed on a day: a fixed hash (FNV-1a, `seedFrom`) of the day number and the game's name. */
export function daySeed(day: number, game: SeededGame): number {
  return seedFrom(`odhd-daily:${day}:${game}`);
}

/** Pasture's flock size on a day, `FLOCK_MIN` to `FLOCK_MAX`, every size as likely as another. */
export function dayFlock(day: number): number {
  return new Rng(seedFrom(`odhd-daily:${day}:pasture:flock`)).int(FLOCK_MIN, FLOCK_MAX);
}

/** The course of day number `day`. */
export function dailyCourse(day: number): Daily {
  return { day, pasture: { seed: daySeed(day, 'pasture'), sheep: dayFlock(day) } };
}

/** The course of the day `at` falls on. */
export function dailyAt(at: Date): Daily {
  return dailyCourse(dayNumber(at));
}

const whole = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const isSeed = (v: unknown): v is number => whole(v) && v >= 0 && v <= 0xffffffff;

/**
 * A post's data (or anything else that came over a wire) as a day's course, or null when it is not one: a post made
 * before there were dailies, data of another shape, a flock no day has. Entries it does not know are dropped (a post
 * that carries a `competition` course too still reads as its Pasture day).
 */
export function parseDaily(data: unknown): Daily | null {
  if (data === null || typeof data !== 'object') return null;
  const { day, pasture } = data as { day?: unknown; pasture?: unknown };
  if (!whole(day) || pasture === null || typeof pasture !== 'object') return null;
  const { seed, sheep } = pasture as { seed?: unknown; sheep?: unknown };
  if (!isSeed(seed) || !whole(sheep) || sheep < FLOCK_MIN || sheep > FLOCK_MAX) return null;
  return { day, pasture: { seed, sheep } };
}
