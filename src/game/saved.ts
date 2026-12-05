import { MODES } from './modes';

/**
 * What a player's page remembers that a server may keep for them (reddit/docs/plan.md, M15; docs/decisions.md
 * 2026-11-27): the settings and the "seen it" flags, as the game and a server speak of them. Names, limits and the
 * rule for the one entry that is split; no DOM, no clock, no request.
 *
 * An entry is one key of the page's own storage and its value, the string the page wrote. A server keeps the strings
 * and reads nothing in them, with one exception: the settings (`SETTINGS_KEY`) are one JSON object, and the entries of
 * it named in `DEVICE_ONLY` belong to the device, not the player (owner 2026-11-27: graphics quality, set low for an
 * old phone, must not follow the player to a desktop). They are taken out of what is sent and of what a server
 * stores (`toServer`), and the device's own are kept when a server's settings are laid over it (`fromServer`).
 *
 * Not here, and so only ever on the device: records, the last runs and the best game of each course (owner
 * 2026-11-27), and whether the day's run is finished, which a server says for itself (plan M5).
 */
export type Saved = Record<string, string>;

/** The settings popup's entry (src/ui/settings.ts `PREFS_KEY`; src/ui/saved.test.ts holds the two together). */
export const SETTINGS_KEY = 'odhd.settings.v1';
/** The entries of the settings that stay on the device. */
export const DEVICE_ONLY: readonly string[] = ['quality', 'listen'];
/** The longest value kept, in characters. The settings are about 200. */
export const MAX_SAVED_VALUE = 2000;

/**
 * Every key that is kept: the first visit's popup was shown (src/ui/demo.ts), the settings, the command pad
 * (src/ui/pad.ts), the hints on the commands and demo buttons, the first stand-off's card (src/ui/standoff-intro.ts `RAM_HELP_KEY`), and each
 * target game's popup (src/ui/app.ts).
 */
export const SAVED_KEYS: readonly string[] = ['sheep.welcomed.v1', SETTINGS_KEY, 'sheep.pad.v1', 'sheep.controlsUsed.v1', 'sheep.demoUsed.v1', 'odhd.ramhelp.v1', ...MODES.map((mode) => `odhd.gameguide.${mode}`)];

export const isSavedKey = (key: string): boolean => SAVED_KEYS.includes(key);

function settingsOf(value: string): Record<string, unknown> | null {
  try {
    const o: unknown = JSON.parse(value);
    return o !== null && typeof o === 'object' && !Array.isArray(o) ? (o as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * An entry as a server keeps it, or null when it is not one a server keeps: a key not in `SAVED_KEYS`, a value too
 * long, settings that are not a JSON object. The settings go without their `DEVICE_ONLY` entries. Applying it twice
 * changes nothing more.
 */
export function toServer(key: string, value: string): string | null {
  if (!isSavedKey(key) || typeof value !== 'string') return null;
  let out = value;
  if (key === SETTINGS_KEY) {
    const o = settingsOf(value);
    if (!o) return null;
    for (const k of DEVICE_ONLY) delete o[k];
    out = JSON.stringify(o);
  }
  return out.length <= MAX_SAVED_VALUE ? out : null;
}

/**
 * The value a device takes for an entry a server kept, given what the device holds now (null: nothing). The server's,
 * except in the settings: there the `DEVICE_ONLY` entries are the device's own, or absent when it has none (the page
 * then uses its defaults). null: the server's value is not one to take, and the device keeps what it has.
 */
export function fromServer(key: string, server: string, device: string | null): string | null {
  const clean = toServer(key, server);
  if (clean === null || key !== SETTINGS_KEY) return clean;
  const o = settingsOf(clean)!;
  const mine = device === null ? null : settingsOf(device);
  for (const k of DEVICE_ONLY) if (mine && Object.hasOwn(mine, k)) o[k] = mine[k];
  return JSON.stringify(o);
}

/** The entries a server keeps out of anything at all: `toServer` of each, the rest left out. null: not an object. */
export function parseSaved(v: unknown): Saved | null {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return null;
  const out: Saved = {};
  for (const [key, value] of Object.entries(v)) {
    const kept = typeof value === 'string' ? toServer(key, value) : null;
    if (kept !== null) out[key] = kept;
  }
  return out;
}
