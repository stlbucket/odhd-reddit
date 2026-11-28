import { dayLabel } from '../../shared/day-label';
import { dailyAt, dayDate, parseDaily, SIM_VERSION, type Daily } from './sim';

/**
 * The day on the server (reddit/docs/plan.md, M1): what a new post is given, what Redis keeps about the day, and what
 * a post answers when the game asks which day it is. Pure, so tools/test-replay.mjs runs it outside Reddit; the calls
 * to Reddit and Redis are in ./post.ts and ../routes/day.ts.
 *
 * The server's clock is the one that decides the day: a player's device is never asked.
 */

/** The data a post made at `now` carries: the course of that UTC day (the game's src/game/daily.ts). */
export function postDataAt(now: Date): Daily {
  return dailyAt(now);
}

/** The game's name, as a post's title begins. */
export const GAME_NAME = 'A Flock to Talk About';

/**
 * The title of a day's post (M2; owner 2026-11-27): `A Flock to Talk About · Day #4 · Mon 30 Nov`. The date is the
 * day's UTC date (../../shared/day-label.ts: the splash says the same day in the same words).
 */
export function postTitle(daily: Daily): string {
  return `${GAME_NAME} \u00b7 ${dayLabel(daily.day, dayDate(daily.day))}`;
}

/** The Redis key of a day's meta, a hash (plan, section 5). */
export const dayMetaKey = (day: number): string => `day:${day}:meta`;

/**
 * The hash's fields: the day's post, the physics it is played on, and each daily game's course. Only Pasture is a
 * daily for now (owner 2026-11-27). One post a day (M2, ./daily-post.ts): `postId` changes on a day only when the post it named is gone and was replaced. While a post is being made the hash also has `posting`.
 */
export function dayMeta(
  daily: Daily,
  postId: string
): Record<string, string> {
  return {
    postId,
    date: dayDate(daily.day),
    simVersion: String(SIM_VERSION),
    'pasture.seed': String(daily.pasture.seed),
    'pasture.sheep': String(daily.pasture.sheep),
  };
}

/** What GET /api/day answers. `daily` is null in a post that carries no day: one made before M1, or outside a post. */
export type DayAnswer = { daily: Daily | null };

/** The answer for a post whose data is `postData`: its own day, however long ago it was made, never today's. */
export function dayAnswer(postData: unknown): DayAnswer {
  return { daily: parseDaily(postData) };
}
