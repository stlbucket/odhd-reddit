/**
 * How a day is named to players (reddit/docs/plan.md, M2 and M10; owner 2026-11-27): `Day #4 · Mon 30 Nov`. The
 * post's title ends with it (server/core/day.ts `postTitle`) and the splash shows it over Play (client/splash.ts).
 * The date is the day's UTC date, written out here and not by the engine's locale code, so a server and every
 * player's device write the same. Pure, and it imports nothing: the splash stays small.
 */
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

/** Day 1's UTC date. It is the game's `DAY_ONE` (src/game/daily.ts), repeated so the splash need not load the game's code; the game repo's tests/reddit-splash.test.ts holds the two together. */
export const DAY_ONE = '2026-11-27';

/** The UTC date of day `day`, `YYYY-MM-DD` (the game's `dayDate`). */
export const dateOfDay = (day: number): string =>
  new Date(Date.parse(`${DAY_ONE}T00:00:00Z`) + (day - 1) * 86_400_000)
    .toISOString()
    .slice(0, 10);

/** `Day #4 · Mon 30 Nov`, for day `day` whose UTC date is `date` (`YYYY-MM-DD`; left out: worked out here). */
export function dayLabel(day: number, date: string = dateOfDay(day)): string {
  const at = new Date(`${date}T00:00:00Z`);
  return `Day #${day} · ${WEEKDAYS[at.getUTCDay()]} ${at.getUTCDate()} ${MONTHS[at.getUTCMonth()]}`;
}

/**
 * The splash's day line for a post whose data is `postData`, or null for a post that carries no day (one made before
 * there were days): then the splash shows no such line. Only the day's number is read.
 */
export function splashDay(postData: unknown): string | null {
  if (postData === null || typeof postData !== 'object') return null;
  const day = (postData as { day?: unknown }).day;
  return typeof day === 'number' && Number.isInteger(day) && day >= 1 ? dayLabel(day) : null;
}
