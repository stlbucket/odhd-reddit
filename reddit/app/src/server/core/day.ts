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

/** The Redis key of a day's meta, a hash (plan, section 5). */
export const dayMetaKey = (day: number): string => `day:${day}:meta`;

/**
 * The hash's fields: the day's post, the physics it is played on, and each daily game's course. Only Pasture is a
 * daily for now (owner 2026-11-27). A second post made on the same day overwrites `postId`: one post a day is M2's.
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
