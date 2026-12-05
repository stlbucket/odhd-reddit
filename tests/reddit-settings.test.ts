import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { save, saved as askSaved, SETTINGS_URL } from '../reddit/app/src/host/settings';
import { REDDIT_HOST } from '../reddit/app/src/host/reddit-host';
import { memorySettings, savedOf, saveSettings, settingsKey } from '../reddit/app/src/server/core/settings';
import { fromServer, isSavedKey, MAX_SAVED_VALUE, parseSaved, SAVED_KEYS, SETTINGS_KEY, toServer } from '../src/game/saved';
import { resolveHost } from '../src/ui/host';
import type { KV } from '../src/ui/records';
import { SAVE_DELAY, savedStorage } from '../src/ui/saved';
import { PREFS_DEFAULTS, PREFS_KEY, readPrefs, writePrefs } from '../src/ui/settings';

/**
 * The settings and "seen it" flags kept for a player (reddit/docs/plan.md, M15): the game's rule for what is kept
 * (src/game/saved.ts), the server's keeping against a store in memory (reddit/app's core imports nothing from Devvit),
 * the page's storage that lays them over the device's (src/ui/saved.ts), and Reddit's host that asks and posts.
 */
const USER = 't2_a';
const WELCOMED = 'sheep.welcomed.v1';

beforeAll(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.useRealTimers());

function device(start: Record<string, string> = {}): KV & { all(): Record<string, string> } {
  const held = new Map(Object.entries(start));
  return { getItem: (k) => held.get(k) ?? null, setItem: (k, v) => void held.set(k, v), all: () => Object.fromEntries(held) };
}
const prefs = (over: Partial<typeof PREFS_DEFAULTS>): string => JSON.stringify({ ...PREFS_DEFAULTS, ...over });

describe('what is kept', () => {
  it('the settings and the seen-it flags, and nothing else the page remembers', () => {
    expect(SETTINGS_KEY).toBe(PREFS_KEY);
    for (const key of [WELCOMED, PREFS_KEY, 'sheep.pad.v1', 'sheep.controlsUsed.v1', 'sheep.demoUsed.v1', 'odhd.gameguide.golden']) expect(isSavedKey(key)).toBe(true);
    // records, the last runs, the best game of each course and the day's gate stay on the device
    for (const key of ['sheep.best.v1', 'sheep.runs.v1', 'sheep.courseBest.v1', 'odhd.daily.done', 'odhd.gameguide.chess', '__proto__']) expect(isSavedKey(key)).toBe(false);
  });

  it('graphics quality is the device\'s: it is never sent, and the device keeps its own when the server\'s settings arrive', () => {
    const sent = toServer(PREFS_KEY, prefs({ quality: 'low', volume: 40 }))!;
    expect(JSON.parse(sent)).toEqual({ ...PREFS_DEFAULTS, volume: 40, quality: undefined, listen: undefined });
    expect(sent).not.toContain('quality');
    expect(sent).not.toContain('listen'); // voice commands are the device's too: the microphone's permission is the browser's
    expect(toServer(PREFS_KEY, sent)).toBe(sent);
    // a phone on low takes the player's volume and stays on low
    const mine = fromServer(PREFS_KEY, sent, prefs({ quality: 'low', volume: 100 }))!;
    expect(readPrefs(device({ [PREFS_KEY]: mine }))).toEqual({ ...PREFS_DEFAULTS, volume: 40, quality: 'low' });
    // a device with no settings of its own (emptied by an upload) starts on the default quality
    expect(readPrefs(device({ [PREFS_KEY]: fromServer(PREFS_KEY, sent, null)! }))).toEqual({ ...PREFS_DEFAULTS, volume: 40 });
    // a quality that reached a server some other way is not taken
    expect(readPrefs(device({ [PREFS_KEY]: fromServer(PREFS_KEY, prefs({ quality: 'low' }), prefs({ quality: 'medium' }))! })).quality).toBe('medium');
    expect(readPrefs(device({ [PREFS_KEY]: fromServer(PREFS_KEY, prefs({ quality: 'low' }), null)! })).quality).toBe(PREFS_DEFAULTS.quality);
  });

  it('only what is one to keep: a known key, a string, not too long, settings that are an object', () => {
    expect(toServer('sheep.best.v1', '1')).toBeNull();
    expect(toServer(WELCOMED, 'x'.repeat(MAX_SAVED_VALUE))).toHaveLength(MAX_SAVED_VALUE);
    expect(toServer(WELCOMED, 'x'.repeat(MAX_SAVED_VALUE + 1))).toBeNull();
    expect(toServer(PREFS_KEY, 'not json')).toBeNull();
    expect(toServer(PREFS_KEY, '[1]')).toBeNull();
    expect(fromServer(PREFS_KEY, 'not json', prefs({}))).toBeNull();
    expect(parseSaved({ [WELCOMED]: '1', 'sheep.best.v1': '{}', 'sheep.pad.v1': 7, [PREFS_KEY]: 'no' })).toEqual({ [WELCOMED]: '1' });
    expect(parseSaved(null)).toBeNull();
    expect(parseSaved('x')).toBeNull();
    expect(parseSaved([])).toBeNull();
  });
});

describe('the server keeps them', () => {
  it('per player, in one hash, an entry at a time', async () => {
    const store = memorySettings();
    expect(await savedOf(store, USER)).toEqual({});
    expect(await saveSettings(store, USER, { settings: { [WELCOMED]: '1' } })).toEqual({ ok: true, saved: 1 });
    expect(await saveSettings(store, USER, { settings: { 'sheep.pad.v1': 'arcade' } })).toEqual({ ok: true, saved: 1 });
    expect(await savedOf(store, USER)).toEqual({ [WELCOMED]: '1', 'sheep.pad.v1': 'arcade' });
    expect(await store.hGetAll(settingsKey(USER))).toEqual({ [WELCOMED]: '1', 'sheep.pad.v1': 'arcade' });
    expect(settingsKey(USER)).toBe('settings:t2_a');
    expect(await savedOf(store, 't2_b')).toEqual({}); // another player's are their own
  });

  it('never stores graphics quality, an unknown key or an over-long value', async () => {
    const store = memorySettings();
    const answer = await saveSettings(store, USER, { settings: { [PREFS_KEY]: prefs({ quality: 'low', muted: true }), 'sheep.best.v1': '{}', [WELCOMED]: 'x'.repeat(MAX_SAVED_VALUE + 1) } });
    expect(answer).toEqual({ ok: true, saved: 1 });
    const kept = await store.hGetAll(settingsKey(USER));
    expect(Object.keys(kept)).toEqual([PREFS_KEY]);
    expect(kept[PREFS_KEY]).not.toContain('quality');
    expect(JSON.parse(kept[PREFS_KEY]!)).toMatchObject({ muted: true });
  });

  it('a body with no settings is refused and changes nothing', async () => {
    const store = memorySettings();
    for (const body of [null, 'x', {}, { settings: 'all' }, { settings: [] }]) expect(await saveSettings(store, USER, body)).toEqual({ ok: false, reason: 'body' });
    expect(await saveSettings(store, USER, { settings: {} })).toEqual({ ok: true, saved: 0 });
    expect(await savedOf(store, USER)).toEqual({});
  });
});

describe("the page's storage", () => {
  it('a device emptied by an upload gets the welcome flag, the volumes and the pad side back, and is not asked again', () => {
    const kv = device();
    const save = vi.fn();
    const page = savedStorage(kv, { [WELCOMED]: '1', [PREFS_KEY]: toServer(PREFS_KEY, prefs({ volume: 30, muted: true, padSide: 'left' }))! }, save)!;
    expect(page.getItem(WELCOMED)).toBe('1');
    expect(readPrefs(page)).toEqual({ ...PREFS_DEFAULTS, volume: 30, muted: true, padSide: 'left' });
    page.flush();
    expect(save).not.toHaveBeenCalled(); // the server has them already
  });

  it('the server\'s value wins over the device\'s, but the device keeps its graphics quality', () => {
    const kv = device({ [PREFS_KEY]: prefs({ quality: 'low', volume: 90 }) });
    const page = savedStorage(kv, { [PREFS_KEY]: toServer(PREFS_KEY, prefs({ volume: 20 }))! }, () => {})!;
    expect(readPrefs(page)).toEqual({ ...PREFS_DEFAULTS, volume: 20, quality: 'low' });
  });

  it('what only the device has is sent up once; records never are', () => {
    vi.useFakeTimers();
    const save = vi.fn();
    savedStorage(device({ [WELCOMED]: '1', 'sheep.best.v1': '{"a":1}', 'sheep.pad.v1': 'arcade' }), { 'sheep.pad.v1': 'arcade' }, save);
    expect(save).not.toHaveBeenCalled();
    vi.advanceTimersByTime(SAVE_DELAY);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ [WELCOMED]: '1' });
  });

  it('a write is sent a moment later, many as one, without quality, and not when nothing changed', () => {
    vi.useFakeTimers();
    const save = vi.fn();
    const kv = device();
    const page = savedStorage(kv, {}, save)!;
    for (const volume of [90, 80, 70]) writePrefs(page, { ...PREFS_DEFAULTS, volume, quality: 'low' });
    page.setItem(WELCOMED, '1');
    page.setItem('sheep.best.v1', '{"a":1}');
    expect(kv.all()['sheep.best.v1']).toBe('{"a":1}'); // the device keeps everything, as before
    expect(readPrefs(kv).quality).toBe('low');
    expect(save).not.toHaveBeenCalled();
    vi.advanceTimersByTime(SAVE_DELAY);
    expect(save).toHaveBeenCalledTimes(1);
    const sent = save.mock.calls[0]![0] as Record<string, string>;
    expect(Object.keys(sent).sort()).toEqual([PREFS_KEY, WELCOMED].sort());
    expect(JSON.parse(sent[PREFS_KEY]!)).toEqual({ ...PREFS_DEFAULTS, volume: 70, quality: undefined, listen: undefined });
    // only the quality changes: the server has nothing new to hear
    writePrefs(page, { ...PREFS_DEFAULTS, volume: 70, quality: 'medium' });
    page.setItem(WELCOMED, '1');
    vi.advanceTimersByTime(SAVE_DELAY * 2);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('flush sends what is waiting at once (the page is being hidden)', () => {
    vi.useFakeTimers();
    const save = vi.fn();
    const page = savedStorage(device(), {}, save)!;
    page.setItem(WELCOMED, '1');
    page.flush();
    expect(save).toHaveBeenCalledWith({ [WELCOMED]: '1' });
    vi.advanceTimersByTime(SAVE_DELAY * 2);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('with no answer from a host the device is left as it is and nothing it had is sent', () => {
    vi.useFakeTimers();
    const save = vi.fn();
    const kv = device({ [WELCOMED]: '1' });
    const page = savedStorage(kv, null, save)!;
    vi.advanceTimersByTime(SAVE_DELAY * 2);
    expect(save).not.toHaveBeenCalled();
    expect(kv.all()).toEqual({ [WELCOMED]: '1' });
    expect(page.getItem(WELCOMED)).toBe('1');
  });

  it('a device that refuses storage: nothing without a host, the host\'s answer in memory with one', () => {
    expect(savedStorage(null, null, () => {})).toBeNull();
    expect(savedStorage(null, { [WELCOMED]: '1' }, () => {})!.getItem(WELCOMED)).toBe('1');
  });

  it('the website keeps nothing anywhere but the device', async () => {
    const host = resolveHost();
    expect(await host.saved()).toBeNull();
    expect(host.save({ [WELCOMED]: '1' })).toBeUndefined();
  });
});

describe("Reddit's host", () => {
  const answering = (body: unknown, ok = true) => vi.fn((_url: string) => Promise.resolve({ ok, json: () => Promise.resolve(body) }));

  it('asks /api/settings and takes only what is one to keep', async () => {
    const fetcher = answering({ settings: { [WELCOMED]: '1', 'sheep.best.v1': '{}' } });
    expect(await askSaved(fetcher)).toEqual({ [WELCOMED]: '1' });
    expect(fetcher.mock.calls[0]![0]).toBe(SETTINGS_URL);
    expect(SETTINGS_URL).toBe('/api/settings');
    expect(await askSaved(answering({ settings: {} }))).toEqual({});
  });

  it('anything else is no answer, and nothing throws', async () => {
    expect(await askSaved(answering({ settings: null }))).toBeNull(); // not logged in
    expect(await askSaved(answering('ok'))).toBeNull();
    expect(await askSaved(answering({ settings: { [WELCOMED]: '1' } }, false))).toBeNull();
    expect(await askSaved(vi.fn(() => Promise.reject(new Error('down'))))).toBeNull();
    expect(await askSaved(vi.fn(() => new Promise<never>(() => {})), 5)).toBeNull(); // no answer in time
  });

  it('posts what changed, so that it outlives the page, and never throws', () => {
    const poster = vi.fn(() => Promise.resolve({}));
    save({ [WELCOMED]: '1' }, poster);
    expect(poster).toHaveBeenCalledWith(SETTINGS_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ settings: { [WELCOMED]: '1' } }), keepalive: true });
    expect(() => save({}, vi.fn(() => Promise.reject(new Error('down'))))).not.toThrow();
    expect(() => save({}, () => { throw new Error('no fetch'); })).not.toThrow();
  });

  it('gives the game both', () => {
    const host = resolveHost(REDDIT_HOST, () => {});
    expect(host.saved).toBe(REDDIT_HOST.saved);
    expect(host.save).toBe(REDDIT_HOST.save);
    expect(SAVED_KEYS.length).toBeGreaterThan(5);
  });
});
