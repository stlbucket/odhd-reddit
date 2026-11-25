import { describe, expect, it } from 'vitest';
import type { ListedRecording } from '../game/recording';
import { RECORDINGS } from '../game/recordings';
import { DEFAULT_HOST } from './host';
import { captureLabel, optionLabel, playable } from './replay';
import { PREFS_DEFAULTS, PREFS_KEY, readPrefs, writePrefs } from './settings';

class MemKV {
  private readonly m = new Map<string, string>();
  getItem(k: string): string | null {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.m.set(k, v);
  }
}

describe('replay mode', () => {
  it('is off until it is switched on, and is kept on the device', () => {
    const kv = new MemKV();
    expect(PREFS_DEFAULTS.replayMode).toBe(false);
    expect(readPrefs(kv).replayMode).toBe(false);
    writePrefs(kv, { ...PREFS_DEFAULTS, replayMode: true });
    expect(readPrefs(kv).replayMode).toBe(true);
    kv.setItem(PREFS_KEY, JSON.stringify({ replayMode: 'yes' }));
    expect(readPrefs(kv).replayMode).toBe(false);
  });

  it('lists only what the page can play: its field, and the games its host offers', () => {
    const rec = (id: string, mode: string, upright: boolean) => ({ id, title: id, log: { mode, upright, ticks: 600 } }) as unknown as ListedRecording;
    const list = [rec('a', 'pasture', true), rec('b', 'competition', true), rec('c', 'pasture', false), rec('d', 'jerky', true), rec('e', 'jerky', false)];
    const ids = (upright: boolean, modes: readonly string[]) => playable(list, upright, modes as typeof DEFAULT_HOST.modes).map((r) => r.id);
    expect(ids(true, ['pasture', 'competition'])).toEqual(['a', 'b']); // Reddit's page
    expect(ids(true, DEFAULT_HOST.modes)).toEqual(['a', 'b', 'd']); // the website on a phone held upright
    expect(ids(false, DEFAULT_HOST.modes)).toEqual(['c', 'e']);
    expect(ids(false, ['competition'])).toEqual([]);
  });

  it('has shipped recordings for Reddit and for the website, named with the game and the length', () => {
    const reddit = playable(RECORDINGS, true, ['pasture', 'competition']);
    expect(new Set(reddit.map((r) => r.log.mode))).toEqual(new Set(['pasture', 'competition']));
    expect(playable(RECORDINGS, false, DEFAULT_HOST.modes).length).toBeGreaterThan(0);
    expect(optionLabel(reddit[0]!)).toMatch(/ · (Pasture|Competition).* · \d+:\d\d$/i);
  });

  it('says on the button when the last game cannot be captured', () => {
    expect(captureLabel(false, null)).toBe('capture last game');
    expect(captureLabel(true, null)).toBe('capture last game');
    expect(captureLabel(true, 'played on changed settings')).toBe('cannot capture');
  });
});
