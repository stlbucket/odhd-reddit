import { parseDaily, type Daily } from '../../../../src/game/daily';
import type { DayRun } from '../../../../src/game/day-run';

export const DAY_URL = '/api/day';
/** How long the game is kept waiting for the day, in ms, from the moment it asks (not from when the request went out). */
export const DAY_PATIENCE = 4000;

type Fetcher = (url: string, init: { cache: 'no-store'; signal?: AbortSignal }) => Promise<{ ok: boolean; json(): Promise<unknown> }>;
/** The day, and the player's attempt at it (M5): what one request to `DAY_URL` answers. */
type Day = { daily: Daily; run: DayRun | null };
type Asked = { answer: Promise<Day | null>; stop: AbortController };

const fetchIt: Fetcher = (url, init) => fetch(url, init);

/** The player's attempt as the server says it, or null for anything that is not that. */
function parseRun(run: unknown): DayRun | null {
  if (run === null || typeof run !== 'object') return null;
  const { state, score } = run as { state?: unknown; score?: unknown };
  if (state === 'logged-out') return { state }; // not logged in (M14): no attempt, and no score
  if (state !== 'unused' && state !== 'spent') return null;
  return typeof score === 'number' ? { state, score } : { state };
}

/** The request itself: a well-formed day, or null for anything else. Never throws, and has no limit of its own. */
function ask(fetcher: Fetcher): Asked {
  const stop = new AbortController();
  const answer = (async () => {
    try {
      const res = await fetcher(DAY_URL, { cache: 'no-store', signal: stop.signal });
      if (!res.ok) return null;
      const body = (await res.json()) as { daily?: unknown; run?: unknown } | null;
      const daily = body !== null && typeof body === 'object' ? parseDaily(body.daily) : null;
      return daily ? { daily, run: parseRun(body?.run) } : null;
    } catch {
      return null;
    }
  })();
  return { answer, stop };
}

/** The request `askAhead` sent, if it has: `daily` then waits for that one and sends no second. */
let ahead: Asked | null = null;

/**
 * Ask for the day now, ahead of the game. Reddit's host script (./host.ts) calls it as it is evaluated, which is before
 * the game's own script has run and so before the game has asked for one model, texture or sound: the small request
 * is on the wire first and never waits in a queue behind them (it did: 6.5 s on a slow browser, the game gave up at 4 s
 * and played a course that was not the day's; docs/decisions.md 2026-11-27). Asking twice sends one request.
 */
export function askAhead(fetcher: Fetcher = fetchIt): void {
  ahead ??= ask(fetcher);
}

/**
 * The host's `daily` on Reddit (reddit/docs/plan.md, M1; the game's src/ui/host.ts): which day the post is, from this
 * app's server (src/server/routes/day.ts). The answer to the request `askAhead` sent, when it has sent one (on Reddit
 * it always has, and the answer is usually there before the game asks); else it asks now. Anything but a well-formed
 * day is "no daily", and the game then lays a course of its own as it always did, holds nothing back and sends nothing:
 * a failed request, an error status, an answer of another shape, or no answer within `patience` ms of the game asking
 * (the game waits for this before its first game). Never throws.
 */
export async function daily(fetcher: Fetcher = fetchIt, patience = DAY_PATIENCE): Promise<Daily | null> {
  return (await day(fetcher, patience, true))?.daily ?? null;
}

/**
 * The host's `dayRun` on Reddit (M5): is the player's one scored attempt at the post's day `unused` or `spent`? It is
 * part of the same answer as `daily`: on Reddit, where the day is asked ahead, it sends no request of its own. `logged-out` (M14): the visitor is
 * not logged in, has no attempt and plays as practice. null: no day, or no answer in time; the page then goes by what
 * the device remembers. Never throws.
 */
export async function dayRun(fetcher: Fetcher = fetchIt, patience = DAY_PATIENCE): Promise<DayRun | null> {
  return (await day(fetcher, patience, false))?.run ?? null;
}

async function day(fetcher: Fetcher, patience: number, loud: boolean): Promise<Day | null> {
  const asked = ahead ?? ask(fetcher);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((done) => {
    timer = setTimeout(() => {
      asked.stop.abort();
      if (loud) console.warn(`[daily] no answer from ${DAY_URL} in ${patience} ms: not the day's course, a course of its own`);
      done(null);
    }, patience);
  });
  try {
    return await Promise.race([asked.answer, late]);
  } finally {
    clearTimeout(timer);
  }
}
