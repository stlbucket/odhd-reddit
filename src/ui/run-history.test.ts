import { describe, expect, it } from 'vitest';
import { SIM_VERSION } from '../game/runlog';
import { Session, type KeptRun } from '../game/session';
import { listedRuns, RunHistory, RUNS_KEY, RUNS_MAX } from './run-history';

class MemKV {
  private readonly m = new Map<string, string>();
  getItem(k: string): string | null {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.m.set(k, v);
  }
}

function played(seed: number, upright = true): KeptRun {
  const s = new Session('pasture', seed, upright);
  s.issue('come_by');
  s.runTicks(30);
  s.finishRun();
  return s.lastRun!;
}

describe("the player's last games", () => {
  it('keeps the last ten, the newest first, and they survive a reload', () => {
    const kv = new MemKV();
    const h = new RunHistory(kv);
    const run = played(1);
    for (let i = 1; i <= RUNS_MAX + 3; i++) expect(h.add(run, i)).toBe(true);
    expect(h.list().map((r) => r.at)).toEqual([13, 12, 11, 10, 9, 8, 7, 6, 5, 4]); // the first three fell off the end
    expect(new RunHistory(kv).list().map((r) => r.at)).toEqual(h.list().map((r) => r.at));
    expect(new RunHistory(kv).list()[0]!.fingerprint).toBe(run.fingerprint);
  });

  it('does not keep a game that will not replay, or one the demo handler worked', () => {
    const h = new RunHistory(new MemKV());
    const run = played(2);
    expect(h.add({ ...run, log: { ...run.log, tuned: true } }, 1)).toBe(false);
    expect(h.add({ ...run, log: { ...run.log, demo: true } }, 2)).toBe(false);
    expect(h.list()).toEqual([]);
  });

  it('drops what another version of the sim played, and anything that is not a list of games', () => {
    const kv = new MemKV();
    const run = played(3);
    kv.setItem(RUNS_KEY, JSON.stringify({ v: 1, runs: [{ ...run, at: 5 }, { ...run, at: 4, log: { ...run.log, simVersion: SIM_VERSION - 1 } }, 'x', null] }));
    expect(new RunHistory(kv).list().map((r) => r.at)).toEqual([5]);
    kv.setItem(RUNS_KEY, 'not json');
    expect(new RunHistory(kv).list()).toEqual([]);
    expect(new RunHistory(null).list()).toEqual([]);
  });

  it('lists for the popup only the games of this page: its field and the games its host offers', () => {
    const h = new RunHistory(new MemKV());
    h.add(played(4, true), 1);
    h.add(played(5, false), 2);
    const when = (at: number) => `t${at}`;
    const up = listedRuns(h.list(), true, ['pasture', 'competition'], when);
    expect(up.map((r) => r.id)).toEqual(['run-1']);
    expect(up[0]!.title).toMatch(/^Your game t1 · [\d,]+ pts$/);
    expect(listedRuns(h.list(), false, ['pasture'], when).map((r) => r.id)).toEqual(['run-2']);
    expect(listedRuns(h.list(), true, ['competition'], when)).toEqual([]);
  });

  it("names the day's run by its day, and keeps that across a reload", () => {
    const kv = new MemKV();
    const h = new RunHistory(kv);
    h.add(played(6, true), 1, 1);
    h.add(played(7, true), 2);
    const titles = listedRuns(new RunHistory(kv).list(), true, ['pasture'], (at) => `t${at}`).map((r) => r.title);
    expect(titles[0]).toMatch(/^Your game t2 · [\d,]+ pts$/);
    expect(titles[1]).toMatch(/^Day #1 · Fri 27 Nov · [\d,]+ pts$/);
  });
});
