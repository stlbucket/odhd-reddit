import { parseDaily, type Daily } from '../../../../src/game/daily';

export const DAY_URL = '/api/day';

type Fetcher = (url: string, init: { cache: 'no-store'; signal?: AbortSignal }) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

/**
 * The host's `daily` on Reddit (reddit/docs/plan.md, M1; the game's src/ui/host.ts): ask this app's server which day
 * the post is (src/server/routes/day.ts). Anything but a well-formed day is "no daily", and the game then lays a
 * course of its own as it always did: a failed request, an error status, an answer of another shape, or no answer
 * within `patience` ms (the game waits for this before it shows its start menu). Never throws.
 */
export async function daily(fetcher: Fetcher = (url, init) => fetch(url, init), patience = 4000): Promise<Daily | null> {
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((done) => {
    timer = setTimeout(() => {
      stop.abort();
      done(null);
    }, patience);
  });
  const asked = (async () => {
    try {
      const res = await fetcher(DAY_URL, { cache: 'no-store', signal: stop.signal });
      if (!res.ok) return null;
      const answer = (await res.json()) as { daily?: unknown } | null;
      return answer !== null && typeof answer === 'object' ? parseDaily(answer.daily) : null;
    } catch {
      return null;
    }
  })();
  try {
    return await Promise.race([asked, late]);
  } finally {
    clearTimeout(timer);
  }
}
