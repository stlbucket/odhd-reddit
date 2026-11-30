import { describe, expect, it } from 'vitest';
import { MODES } from '../game/modes';
import type { ListedRecording } from '../game/recording';
import { RECORDINGS } from '../game/recordings';
import { DEFAULT_HOST } from './host';
import { CAPTURE_LABEL, captureName, firstGame, listedOn, optionLabel, placePopup, playable, stopsAs, tutorials, WATCH_NAME, WATCH_SAYS } from './replay';
import { PREFS_DEFAULTS, PREFS_KEY, readPrefs, WATCHES, writePrefs } from './settings';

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
  it('allows capture until it is switched off, kept on the device; the old replay mode setting is not read', () => {
    const kv = new MemKV();
    expect(PREFS_DEFAULTS.allowCapture).toBe(true);
    expect(readPrefs(kv).allowCapture).toBe(true);
    writePrefs(kv, { ...PREFS_DEFAULTS, allowCapture: false });
    expect(readPrefs(kv).allowCapture).toBe(false);
    kv.setItem(PREFS_KEY, JSON.stringify({ allowCapture: 'no' }));
    expect(readPrefs(kv).allowCapture).toBe(true);
    kv.setItem(PREFS_KEY, JSON.stringify({ replayMode: false })); // a device that had replay mode off, its default then
    expect(readPrefs(kv).allowCapture).toBe(true);
  });

  it('lists only what the page can play: its field, and the games its host offers', () => {
    const rec = (id: string, mode: string, upright: boolean) => ({ id, title: id, log: { mode, upright, ticks: 600 } }) as unknown as ListedRecording;
    const list = [rec('a', 'pasture', true), rec('b', 'competition', true), rec('c', 'pasture', false), rec('d', 'jerky', true), rec('e', 'jerky', false)];
    const ids = (upright: boolean, modes: readonly string[]) => playable(list, upright, modes as typeof DEFAULT_HOST.modes).map((r) => r.id);
    expect(ids(true, ['pasture', 'competition'])).toEqual(['a', 'b']); // Reddit's page
    expect(ids(true, DEFAULT_HOST.modes)).toEqual(['a', 'b']); // the website on a phone held upright: the two main games too
    expect(ids(false, DEFAULT_HOST.modes)).toEqual(['c']);
    expect(ids(true, MODES)).toEqual(['a', 'b', 'd']); // every game (?dev-mode=1)
    expect(ids(false, MODES)).toEqual(['c', 'e']);
    expect(ids(false, ['competition'])).toEqual([]);
  });

  it('keeps a tutorial out of the library and lists it for the tutorials button: the Training Paddock on every host', () => {
    const rec = (id: string, mode: string, upright: boolean, difficulty?: string) => ({ id, title: id, difficulty, log: { mode, upright, ticks: 600 } }) as unknown as ListedRecording;
    const list = [rec('a', 'pasture', true, 'easy'), rec('t', 'tutorial', true, 'tutorial'), rec('w', 'tutorial', false, 'tutorial'), rec('p', 'pasture', true, 'tutorial'), rec('j', 'jerky', true, 'tutorial'), rec('x', 'tutorial', true)];
    const ids = (of: typeof playable, upright: boolean, modes: readonly string[]) => of(list, upright, modes as typeof DEFAULT_HOST.modes).map((r) => r.id);
    expect(ids(playable, true, ['pasture'])).toEqual(['a']);
    expect(ids(playable, true, MODES)).toEqual(['a', 'x']); // a game somebody played on the paddock that is no tutorial: only where the paddock is offered
    expect(ids(tutorials, true, ['pasture'])).toEqual(['t', 'p']); // Reddit: the paddock is no game of its own, and its tutorials are listed all the same
    expect(ids(tutorials, false, ['pasture'])).toEqual(['w']);
    expect(ids(tutorials, true, ['competition'])).toEqual(['t']); // a tutorial on Pasture is not for a host without Pasture
    expect(ids(tutorials, true, MODES)).toEqual(['t', 'p', 'j']);
    const field = [...list, rec('f', 'tutorial2', true, 'tutorial')]; // the Training Field, the second tutorial's board, is every host's too
    expect(tutorials(field, true, ['competition']).map((r) => r.id)).toEqual(['t', 'f']);
    expect(playable(field, true, MODES).map((r) => r.id)).toEqual(['a', 'x']);
  });

  it('offers a first visit the first recorded game of the game just started, and nothing where the page has none', () => {
    const reddit = playable(RECORDINGS, true, ['pasture', 'competition']);
    expect(firstGame(reddit, 'pasture')?.id).toBe(reddit[0]!.id);
    expect(firstGame(reddit, 'competition')).toBeNull();
    expect(firstGame(playable(RECORDINGS, false, DEFAULT_HOST.modes), 'pasture')).toBeNull(); // the landscape page
  });

  it('has a shipped recording for the upright page, named with the game and the length, and lists none where there is none', () => {
    const reddit = playable(RECORDINGS, true, ['pasture', 'competition']);
    expect(new Set(reddit.map((r) => r.log.mode))).toEqual(new Set(['pasture']));
    expect(playable(RECORDINGS, false, DEFAULT_HOST.modes)).toEqual([]); // (the landscape page: its dropdown says so)
    expect(optionLabel(reddit[0]!)).toBe('Nice and Easy · Pasture · 0:16');
    expect(optionLabel(reddit[0]!, false)).toBe('Nice and Easy · 0:16'); // (0:00 until it is played and captured again on sim version 6) a name the page made does not say which game
  });

  it('watches a recorded game as the radio of the popup says: a tutorial at first, and whatever was last chosen', () => {
    const kv = new MemKV();
    expect(readPrefs(kv).watch).toBe('tutorial');
    expect(WATCHES).toEqual(['tutorial', 'demo', 'replay', 'play']); // the radios, in this order
    expect(WATCHES.map((w) => WATCH_NAME[w])).toEqual(['tutorial', 'demo', 'watch', 'play']); // …and what they say: a replay is `watch`
    expect(WATCHES.filter(stopsAs)).toEqual(['tutorial', 'demo']);
    for (const w of WATCHES) {
      writePrefs(kv, { ...PREFS_DEFAULTS, watch: w });
      expect(readPrefs(kv).watch).toBe(w);
      expect(WATCH_SAYS[w]).not.toBe('');
    }
  });

  it('says on the button when the last game cannot be captured', () => {
    expect(CAPTURE_LABEL).toBe('Capture');
  });
});

describe('the popup of a stop', () => {
  const stage = { w: 1000, h: 600 };
  const box = { w: 340, h: 200 };
  const under = (at: { x: number; y: number }, p: { x: number; y: number }) => p.x >= at.x && p.x <= at.x + box.w && p.y >= at.y && p.y <= at.y + box.h;

  it('is never over the dog, wherever he is', () => {
    for (let x = 0; x <= stage.w; x += 50) {
      for (let y = 0; y <= stage.h; y += 50) expect(under(placePopup(stage, box, { x, y }, []), { x, y })).toBe(false);
    }
  });

  it('keeps off the pad, and goes to the foot of the pasture when the dog is not in the picture', () => {
    const pad = { x: 650, y: 0, w: 350, h: 180 };
    const at = placePopup(stage, box, { x: 200, y: 500 }, [pad]); // the dog bottom left: the far corner is the pad's
    expect(at.x + box.w <= pad.x || at.y >= pad.y + pad.h).toBe(true);
    expect(under(at, { x: 200, y: 500 })).toBe(false);
    expect(placePopup(stage, box, null, [])).toEqual({ x: 330, y: 356 });
  });

  it('keeps off the sheep too: over none when a place is clear, and never over the dog to spare a sheep', () => {
    const flock = [{ x: 420, y: 430 }, { x: 500, y: 450 }, { x: 560, y: 420 }, { x: 150, y: 300 }, { x: 880, y: 320 }];
    const dog = { x: 500, y: 60 }; // at the top: without the sheep the popup would go to the foot, over the flock
    const at = placePopup(stage, box, dog, [], 10, 44, flock);
    for (const p of [dog, ...flock]) expect(under(at, p)).toBe(false);
    const everywhere = [];
    for (let x = 25; x < stage.w; x += 50) for (let y = 25; y < stage.h; y += 50) everywhere.push({ x, y });
    expect(under(placePopup(stage, box, { x: 500, y: 300 }, [], 10, 44, everywhere), { x: 500, y: 300 })).toBe(false);
  });
});

describe('the name the capture popup offers', () => {
  it('is the title the game earned and how long it ran, or the game\'s own title when it earned none', () => {
    expect(captureName('Trial Champion', 'competition', 33 * 60)).toBe('Trial Champion-0:33');
    expect(captureName('', 'pasture', 75 * 60)).toBe('Pasture-1:15');
  });

  it("is a library game's own name when the game is on its course, as its practice is (owner 2026-11-30)", () => {
    const nice = RECORDINGS.find((r) => r.id === 'nice-and-easy')!;
    expect(listedOn(RECORDINGS, nice.log)).toMatchObject({ id: 'nice-and-easy', title: 'Nice and Easy', difficulty: 'easy' });
    expect(listedOn(RECORDINGS, { ...nice.log, seed: nice.log.seed + 1 })).toBeNull(); // another course: the title it earned
    expect(listedOn(RECORDINGS, { ...nice.log, upright: !nice.log.upright })).toBeNull(); // the other field is another course
    expect(listedOn(RECORDINGS, { ...nice.log, sheep: 12 })).toBeNull(); // and so is another flock
  });
});
