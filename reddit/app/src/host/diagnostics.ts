import { DIAGNOSTICS_URL } from '../shared/allow-list';

type Fetcher = (url: string, init: { cache: 'no-store' }) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

/**
 * The host's `mayDiagnose` on Reddit (issue #46; the game's src/ui/host.ts): ask this app's server whether the player
 * is on the subreddit's allow-list (src/server/routes/diagnostics.ts). Anything but a plain yes is a no: a failed
 * request, an error status, an answer of another shape. Never throws.
 */
export async function mayDiagnose(fetcher: Fetcher = (url, init) => fetch(url, init)): Promise<boolean> {
  try {
    const res = await fetcher(DIAGNOSTICS_URL, { cache: 'no-store' });
    if (!res.ok) return false;
    const answer = (await res.json()) as { allowed?: unknown } | null;
    return answer !== null && typeof answer === 'object' && answer.allowed === true;
  } catch {
    return false;
  }
}

/**
 * The host's `version` on Reddit (owner 2026-11-30): the version of the app this subreddit has installed, `0.0.100`,
 * which the same answer carries, for the diagnostics popup's report. Null when it is not said. Never throws.
 */
export async function appVersion(fetcher: Fetcher = (url, init) => fetch(url, init)): Promise<string | null> {
  try {
    const res = await fetcher(DIAGNOSTICS_URL, { cache: 'no-store' });
    if (!res.ok) return null;
    const answer = (await res.json()) as { version?: unknown } | null;
    return answer !== null && typeof answer === 'object' && typeof answer.version === 'string' && answer.version !== '' ? answer.version : null;
  } catch {
    return null;
  }
}
