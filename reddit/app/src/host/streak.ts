import type { Streak } from '../../../../src/game/day-run';

/**
 * The player's streak on Reddit (reddit/docs/plan.md, M11; the game's src/ui/host.ts `streak`): asked of this app's
 * server (src/server/routes/streak.ts). Never throws: anything but a well-formed streak is null, and the page then
 * says nothing of one.
 */
export const STREAK_URL = '/api/streak';

type Fetcher = (url: string, init: { cache: 'no-store' }) => Promise<{ ok: boolean; json(): Promise<unknown> }>;
const fetchIt: Fetcher = (url, init) => fetch(url, init);

const count = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

export async function streak(fetcher: Fetcher = fetchIt): Promise<Streak | null> {
  try {
    const res = await fetcher(STREAK_URL, { cache: 'no-store' });
    if (!res.ok) return null;
    const body = (await res.json()) as { streak?: unknown } | null;
    const s = body !== null && typeof body === 'object' ? body.streak : null;
    if (s === null || typeof s !== 'object') return null;
    const { current, best, today } = s as Record<string, unknown>;
    if (!count(current) || !count(best)) return null;
    return { current, best, today: today === true };
  } catch {
    return null;
  }
}
