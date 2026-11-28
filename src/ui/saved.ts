import { fromServer, SAVED_KEYS, toServer, type Saved } from '../game/saved';
import type { KV } from './records';

/**
 * The page's storage where a host keeps a player's settings and "seen it" flags for them (reddit/docs/plan.md, M15;
 * host.ts `saved`, `save`; src/game/saved.ts says which entries and how). Reddit empties `localStorage` with every
 * new version of the app, so there each of those entries is also kept by the server, per player.
 *
 * It is the device's storage still: every part of the page reads and writes it as before (records.ts `KV`). Two things
 * are added. As the page loads, what the host kept is laid over the device's (`saved`): the host's value wins, except
 * the settings' device-only entries (graphics quality), which stay the device's; an entry only the device has is
 * sent up once. And a write of a kept entry is passed to the host (`save`), a moment later and several at once, so a
 * slider that is dragged is one request, not thirty; `flush` sends what is waiting now (the page is being hidden).
 *
 * With no host answer (`saved` null: the website, a player who is not logged in, no answer in time) nothing is laid
 * over and nothing the device already had is sent; a later write is still offered to `save`, which on the website does
 * nothing. A device that refuses storage gets one in memory when the host answered, so the answer is not lost on it.
 */
export interface SavedKV extends KV {
  /** Send what is waiting, now. */
  flush(): void;
}

/** How long a write waits for others before it is sent, in ms. */
export const SAVE_DELAY = 1000;

function memory(): KV {
  const held = new Map<string, string>();
  return { getItem: (key) => held.get(key) ?? null, setItem: (key, value) => void held.set(key, value) };
}

export function savedStorage(kv: KV | null, saved: Saved | null, save: (entries: Saved) => void, delay = SAVE_DELAY): SavedKV | null {
  const under = kv ?? (saved ? memory() : null);
  if (!under) return null;
  /** What the host holds, as far as this page knows. */
  const sent = new Map<string, string>();
  let queue: Saved = {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  const read = (key: string): string | null => {
    try {
      return under.getItem(key);
    } catch {
      return null;
    }
  };
  const flush = (): void => {
    clearTimeout(timer);
    timer = undefined;
    const batch = queue;
    queue = {};
    if (Object.keys(batch).length === 0) return;
    for (const [key, value] of Object.entries(batch)) sent.set(key, value);
    try {
      save(batch);
    } catch {
      /* a host that throws loses this batch, never the game */
    }
  };
  const offer = (key: string, value: string): void => {
    const out = toServer(key, value);
    if (out === null) return;
    if (sent.get(key) === out) {
      delete queue[key];
      return;
    }
    queue[key] = out;
    timer ??= setTimeout(flush, delay);
  };
  if (saved) {
    let taken = 0;
    for (const [key, value] of Object.entries(saved)) {
      const mine = fromServer(key, value, read(key));
      if (mine === null) continue;
      sent.set(key, toServer(key, value)!);
      try {
        under.setItem(key, mine);
        taken++;
      } catch {
        /* storage is full or blocked: this visit goes without it */
      }
    }
    let up = 0;
    for (const key of SAVED_KEYS) {
      if (sent.has(key)) continue;
      const mine = read(key);
      if (mine === null) continue;
      offer(key, mine);
      up++;
    }
    console.info(`[saved] ${taken} kept by the host laid over this device, ${up} of this device's to send`);
  }
  return {
    getItem: (key) => under.getItem(key),
    setItem: (key, value) => {
      under.setItem(key, value);
      offer(key, value);
    },
    flush,
  };
}

/** `flush` whenever the page is hidden or left: a phone may never show it again. */
export function flushOnHide(doc: Document, win: Window, kv: SavedKV | null): void {
  if (!kv) return;
  doc.addEventListener('visibilitychange', () => {
    if (doc.visibilityState === 'hidden') kv.flush();
  });
  win.addEventListener('pagehide', () => kv.flush());
}
