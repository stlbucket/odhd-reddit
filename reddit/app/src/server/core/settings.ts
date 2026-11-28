import { parseSaved, type Saved } from './sim';

/**
 * The settings and "seen it" flags kept for a player (reddit/docs/plan.md, M15): Reddit empties a web view's
 * `localStorage` with every new version of the app, so the page's own memory of them does not last, and this does.
 *
 * One Redis hash a player, `settings:{userId}`: a field is a key of the page's storage, its value the string the page
 * wrote. It never expires. Which keys, how long a value may be, and the one thing read inside a value (the settings'
 * device-only entries, graphics quality, are never stored: owner 2026-11-27) are the game's own rule
 * (src/game/saved.ts `parseSaved`), applied on the way in and again on the way out. Nothing else is interpreted:
 * the page reads its own values as it always did.
 *
 * It imports nothing from Devvit: the store is handed in, so tests/reddit-settings.test.ts and the local preview run
 * the same code against a store in memory. The route that hands it Reddit's Redis is ../routes/settings.ts.
 */

/** The part of Redis this needs (Devvit's client has these). */
export interface SettingsStore {
  hGetAll(key: string): Promise<Record<string, string>>;
  hSet(key: string, fieldValues: Record<string, string>): Promise<unknown>;
}

export const settingsKey = (userId: string): string => `settings:${userId}`;

/** What is kept for the player: nothing yet is `{}`. */
export async function savedOf(store: SettingsStore, userId: string): Promise<Saved> {
  return parseSaved(await store.hGetAll(settingsKey(userId))) ?? {};
}

/** What `saveSettings` answers: how many entries were kept, or why none. */
export type SaveAnswer = { ok: true; saved: number } | { ok: false; reason: 'body' };

/**
 * Keep the entries of `body` (`{ settings: { key: value } }`) for the player, over what is there; an entry not named
 * stays as it is. An entry that is not one to keep (an unknown key, a value too long or not a string) is left out,
 * the rest are kept. `body`: no `settings` object at all.
 */
export async function saveSettings(store: SettingsStore, userId: string, body: unknown): Promise<SaveAnswer> {
  const entries = parseSaved(body !== null && typeof body === 'object' ? (body as { settings?: unknown }).settings : null);
  if (!entries) return { ok: false, reason: 'body' };
  const saved = Object.keys(entries).length;
  if (saved > 0) await store.hSet(settingsKey(userId), entries);
  return { ok: true, saved };
}

/** A store in memory, for the tests and the local preview. */
export function memorySettings(): SettingsStore {
  const hashes = new Map<string, Record<string, string>>();
  return {
    hGetAll: (key) => Promise.resolve({ ...(hashes.get(key) ?? {}) }),
    hSet: (key, fieldValues) => {
      hashes.set(key, { ...(hashes.get(key) ?? {}), ...fieldValues });
      return Promise.resolve(Object.keys(fieldValues).length);
    },
  };
}
