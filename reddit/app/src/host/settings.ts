import { parseSaved, type Saved } from '../../../../src/game/saved';

/**
 * The settings and "seen it" flags this app's server keeps for the player (reddit/docs/plan.md, M15; the game's
 * src/ui/host.ts `saved`, `save`; src/server/routes/settings.ts). Neither throws.
 */
export const SETTINGS_URL = '/api/settings';
/** How long the game is kept waiting for them, in ms, from the moment it asks (it asks while its models load). */
export const SETTINGS_PATIENCE = 4000;

type Reply = { ok: boolean; json(): Promise<unknown> };
type Getter = (url: string, init: { cache: 'no-store'; signal?: AbortSignal }) => Promise<Reply>;
type Poster = (url: string, init: { method: 'POST'; headers: Record<string, string>; body: string; keepalive: true }) => Promise<unknown>;
type Asked = { answer: Promise<Saved | null>; stop: AbortController };

const getIt: Getter = (url, init) => fetch(url, init);
const postIt: Poster = (url, init) => fetch(url, init);

function ask(fetcher: Getter): Asked {
  const stop = new AbortController();
  const answer = (async () => {
    try {
      const res = await fetcher(SETTINGS_URL, { cache: 'no-store', signal: stop.signal });
      if (!res.ok) return null;
      const body = (await res.json()) as { settings?: unknown } | null;
      return body !== null && typeof body === 'object' ? parseSaved(body.settings) : null;
    } catch {
      return null;
    }
  })();
  return { answer, stop };
}

/** The request `askSavedAhead` sent, if it has: `saved` then waits for that one and sends no second. */
let ahead: Asked | null = null;

/** Ask now, ahead of the game and its assets, as the day is asked (./daily.ts `askAhead`). Asking twice sends one request. */
export function askSavedAhead(fetcher: Getter = getIt): void {
  ahead ??= ask(fetcher);
}

/**
 * The host's `saved`: what the server keeps for the player, `{}` when nothing yet. null (the page then goes by the
 * device alone): a player who is not logged in, a failed request, an answer of another shape, or none within
 * `patience` ms of the game asking.
 */
export async function saved(fetcher: Getter = getIt, patience = SETTINGS_PATIENCE): Promise<Saved | null> {
  const asked = ahead ?? ask(fetcher);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((done) => {
    timer = setTimeout(() => {
      asked.stop.abort();
      console.warn(`[saved] no answer from ${SETTINGS_URL} in ${patience} ms: this device's own settings`);
      done(null);
    }, patience);
  });
  try {
    return await Promise.race([asked.answer, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** The host's `save`: entries that changed. `keepalive`: the request outlives a page that is being closed. */
export function save(entries: Saved, fetcher: Poster = postIt): void {
  try {
    void fetcher(SETTINGS_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ settings: entries }), keepalive: true }).catch(() => {});
  } catch {
    /* nothing to do: the device still has them */
  }
}
