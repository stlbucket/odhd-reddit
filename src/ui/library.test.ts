import { describe, expect, it } from 'vitest';
import { RECORDING_KIND, type ListedRecording } from '../game/recording';
import { Session, type KeptRun } from '../game/session';
import { BESTS_KEY, CourseBests, courseKey, kindSaid, libraryRows } from './library';

class MemKV {
  private readonly m = new Map<string, string>();
  getItem(k: string): string | null {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.m.set(k, v);
  }
}

/** A finished run, said to have been won in `ticks`. */
function won(seed: number, ticks: number, over: Partial<KeptRun['log']> = {}): KeptRun {
  const s = new Session('pasture', seed, true);
  s.issue('come_by');
  s.runTicks(30);
  s.finishRun();
  const run = s.lastRun!;
  return { ...run, log: { ...run.log, ticks, claimed: { ...run.log.claimed, won: true, bust: false }, ...over } };
}

const listed = (run: KeptRun, id: string): ListedRecording => ({ kind: RECORDING_KIND, log: run.log, fingerprint: run.fingerprint, note: '', id, title: id });

/** A finished run said to have scored `score` in `ticks`. */
const scored = (seed: number, score: number, ticks: number, over: Partial<KeptRun['log']> = {}): KeptRun => {
  const run = won(seed, ticks, over);
  return { ...run, log: { ...run.log, claimed: { ...run.log.claimed, score, ...over.claimed } } };
};

describe("the library's best games", () => {
  it('keeps the game with the most points on each course, the faster of two the same, across a reload', () => {
    const kv = new MemKV();
    const b = new CourseBests(kv);
    expect(b.bestRun(scored(1, 1, 1).log)).toBeNull();
    expect(b.add(scored(1, 5000, 6000))).toBe(true);
    expect(b.add(scored(1, 4000, 3000))).toBe(false); // faster, but fewer points
    expect(b.add(scored(1, 5000, 7000))).toBe(false); // the same points, slower
    expect(b.add(scored(1, 5000, 5400))).toBe(true); // the same points, faster
    expect(b.add(scored(1, 9000, 8000))).toBe(true);
    expect(b.add(scored(2, 100, 9000))).toBe(true); // another course
    const kept = new CourseBests(kv).bestRun(scored(1, 1, 1).log)!; // whole, to be watched again
    expect([kept.log.claimed.score, kept.log.ticks]).toEqual([9000, 8000]);
    expect(kept.fingerprint).toBe(won(1, 1).fingerprint);
    expect(kept.log.inputs).toEqual(won(1, 1).log.inputs);
    expect(new CourseBests(kv).bestRun(scored(2, 1, 1).log)!.log.claimed.score).toBe(100);
    expect(kv.getItem(BESTS_KEY)).toContain(courseKey(won(1, 1).log));
  });

  it('counts only a game of the player that scored, on settings nobody changed', () => {
    const b = new CourseBests(new MemKV());
    const run = scored(3, 500, 100);
    expect(b.add(scored(3, 0, 100))).toBe(false);
    expect(b.add({ ...run, log: { ...run.log, claimed: { ...run.log.claimed, bust: true } } })).toBe(false);
    expect(b.add(scored(3, 500, 100, { demo: true }))).toBe(false);
    expect(b.add(scored(3, 500, 100, { tuned: true }))).toBe(false);
    expect(b.bestRun(run.log)).toBeNull();
  });

  it('keeps the two fields and the sim versions apart, and survives storage that is unreadable or missing', () => {
    const run = scored(4, 500, 100);
    expect(courseKey(run.log)).not.toBe(courseKey({ ...run.log, upright: false }));
    expect(courseKey(run.log)).not.toBe(courseKey({ ...run.log, simVersion: run.log.simVersion + 1 }));
    const kv = new MemKV();
    kv.setItem(BESTS_KEY, '{nonsense');
    expect(new CourseBests(kv).bestRun(run.log)).toBeNull();
    const none = new CourseBests(null);
    expect(none.add(run)).toBe(true);
    expect(none.bestRun(run.log)!.log.ticks).toBe(100);
  });

  it("lists every game with its own result and the player's best, marked when it has no fewer points", () => {
    const b = new CourseBests(new MemKV());
    b.add(scored(5, 8000, 3000));
    b.add(scored(6, 100, 9000));
    const rank = (_: unknown, score: number) => (score >= 5000 ? 'Champion' : 'Novice');
    const games = [listed(scored(5, 7000, 3600), 'a'), listed(scored(6, 6000, 6000), 'b'), listed(scored(7, 0, 60, { claimed: { ...won(7, 1).log.claimed, bust: true, score: 0 } }), 'c')];
    const rows = libraryRows(games, b, rank);
    expect(rows.map((r) => [r.id, r.standard, r.best, r.beaten])).toEqual([
      ['a', { title: 'Champion', score: 7000, time: '1:00' }, { title: 'Champion', score: 8000, time: '0:50' }, true],
      ['b', { title: 'Champion', score: 6000, time: '1:40' }, { title: 'Novice', score: 100, time: '2:30' }, false],
      ['c', { title: 'BUST', score: 0, time: '0:01' }, null, false],
    ]);
    expect(rows[0]!.game).toBe('Pasture');
    // how hard a game is, where the list says, is said after its kind and never in its name (owner 2026-11-29)
    expect(kindSaid(rows[0]!)).toBe('');
    const hard = libraryRows([{ ...games[0]!, difficulty: 'difficult' }], b, rank)[0]!;
    expect([hard.title, kindSaid(hard)]).toEqual([games[0]!.title, 'difficult']);
    expect(kindSaid({ game: 'Standoff City', difficulty: 'easy' })).toBe('Standoff City · easy');
  });
});
