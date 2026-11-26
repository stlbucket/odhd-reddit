import { describe, expect, it } from 'vitest';
import { RECORDING_KIND, type ListedRecording } from '../game/recording';
import { Session, type KeptRun } from '../game/session';
import { BESTS_KEY, CourseBests, courseKey, libraryRows } from './library';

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

describe("the library's best times", () => {
  it('keeps the fastest win on each course, across a reload', () => {
    const kv = new MemKV();
    const b = new CourseBests(kv);
    expect(b.best(won(1, 1).log)).toBeNull();
    expect(b.add(won(1, 6000))).toBe(true);
    expect(b.add(won(1, 7000))).toBe(false); // slower
    expect(b.add(won(1, 5400))).toBe(true);
    expect(b.add(won(2, 9000))).toBe(true); // another course
    expect(new CourseBests(kv).best(won(1, 1).log)).toBe(5400);
    expect(new CourseBests(kv).best(won(2, 1).log)).toBe(9000);
    const kept = new CourseBests(kv).bestRun(won(1, 1).log)!; // whole, to be watched again
    expect(kept.fingerprint).toBe(won(1, 1).fingerprint);
    expect(kept.log.inputs).toEqual(won(1, 5400).log.inputs);
    expect(kv.getItem(BESTS_KEY)).toContain(courseKey(won(1, 1).log));
  });

  it('counts only a game the player won, on settings nobody changed', () => {
    const b = new CourseBests(new MemKV());
    const run = won(3, 100);
    expect(b.add({ ...run, log: { ...run.log, claimed: { ...run.log.claimed, won: false } } })).toBe(false);
    expect(b.add({ ...run, log: { ...run.log, claimed: { ...run.log.claimed, bust: true } } })).toBe(false);
    expect(b.add(won(3, 100, { demo: true }))).toBe(false);
    expect(b.add(won(3, 100, { tuned: true }))).toBe(false);
    expect(b.best(run.log)).toBeNull();
  });

  it('keeps the two fields and the sim versions apart, and survives storage that is unreadable or missing', () => {
    const run = won(4, 100);
    expect(courseKey(run.log)).not.toBe(courseKey({ ...run.log, upright: false }));
    expect(courseKey(run.log)).not.toBe(courseKey({ ...run.log, simVersion: run.log.simVersion + 1 }));
    const kv = new MemKV();
    kv.setItem(BESTS_KEY, '{nonsense');
    expect(new CourseBests(kv).best(run.log)).toBeNull();
    const none = new CourseBests(null);
    expect(none.add(run)).toBe(true);
    expect(none.best(run.log)).toBe(100);
  });

  it('lists every game with its standard time and the best, marked when it is no slower', () => {
    const b = new CourseBests(new MemKV());
    b.add(won(5, 3000));
    b.add(won(6, 9000));
    const rows = libraryRows([listed(won(5, 3600), 'a'), listed(won(6, 6000), 'b'), listed(won(7, 60), 'c')], b);
    expect(rows.map((r) => [r.id, r.standard, r.best, r.beaten])).toEqual([['a', '1:00', '0:50', true], ['b', '1:40', '2:30', false], ['c', '0:01', '', false]]);
    expect(rows[0]!.game).toBe('Pasture');
  });
});
