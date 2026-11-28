/**
 * Join the community on Reddit (reddit/docs/plan.md, M13; the game's src/ui/host.ts `mayJoin`, `join`): asked of this
 * app's server (src/server/routes/join.ts). Neither throws: anything but a plain yes is no, and the page then offers
 * no button, or says the join did not go through.
 */
export const JOIN_URL = '/api/subscribe';

type Fetcher = (url: string, init: { cache: 'no-store'; method?: 'POST' }) => Promise<{ ok: boolean; json(): Promise<unknown> }>;
const fetchIt: Fetcher = (url, init) => fetch(url, init);

async function said(fetcher: Fetcher, key: 'offer' | 'ok', method?: 'POST'): Promise<boolean> {
  try {
    const res = await fetcher(JOIN_URL, method ? { cache: 'no-store', method } : { cache: 'no-store' });
    if (!res.ok) return false;
    const body = (await res.json()) as Record<string, unknown> | null;
    return body !== null && typeof body === 'object' && body[key] === true;
  } catch {
    return false;
  }
}

/** Is `join the community` offered to this player? */
export function mayJoin(fetcher: Fetcher = fetchIt): Promise<boolean> {
  return said(fetcher, 'offer');
}

/** The player pressed it: true once they are subscribed. */
export async function join(fetcher: Fetcher = fetchIt): Promise<boolean> {
  const ok = await said(fetcher, 'ok', 'POST');
  console.info(ok ? '[join] joined the community' : '[join] the join did not go through');
  return ok;
}
