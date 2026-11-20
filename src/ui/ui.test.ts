import { describe, expect, it } from 'vitest';
import { clock, commandLabel, dailySeed, esc, fmt, hotkey, pct, stressBar } from './format';
import { bandOf, isTuned, Records, snapshotDefaults, type KV, type RunScore } from './records';

class MemKV implements KV {
  m = new Map<string, string>();
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
}
class BrokenKV implements KV {
  getItem(): string | null {
    throw new Error('denied');
  }
  setItem(): void {
    throw new Error('denied');
  }
}

const run = (over: Partial<RunScore> = {}): RunScore => ({
  mode: 'course', total: 5000, percent: 0.42, wave: 0, bust: false, won: true, rank: { name: 'Drover' },
  awards: ['Clean Sweep'], jackpots: [], objectives: [{ id: 'no_rush', state: 'met' }, { id: 'few_words', state: 'lost' }], specials: ['golden', 'golden'],
  categories: { calm: { grade: 'A' }, flow: { grade: 'B' }, control: { grade: 'C' }, safety: { grade: 'A' } }, ...over,
});

describe('format', () => {
  it('formats points, clocks and percents like the prototype', () => {
    expect(fmt(12345.6)).toBe('12,346');
    expect(clock(0)).toBe('0:00');
    expect(clock(75.9)).toBe('1:15');
    expect(clock(-3)).toBe('0:00');
    expect(pct(0.0123)).toBe('1.2 %');
    expect(pct(0.5)).toBe('50 %');
    expect(pct(12.345)).toBe('1,235 %');
    expect(esc('<b>&"')).toBe('&lt;b&gt;&amp;&quot;');
    expect(dailySeed(new Date(2026, 10, 19))).toBe(20261119);
  });

  it('labels commands as the pad flashes them', () => {
    expect(commandLabel('away', 'come_by', {})).toBe('COME BY');
    expect(commandLabel('away', 'come_by', { easy: true })).toBe('COME EASY');
    expect(commandLabel('easy', 'walk_on', {})).toBe('SHOVE');
    expect(commandLabel('easy', 'walk_on', { impulse: 'bark' })).toBe('BARK');
    expect(commandLabel('walk_on', 'walk_on', { impulse: 'bark' })).toBe('WALK ON');
    expect(commandLabel('x', 'lie_down', { side: -1 })).toBe('LEFT DOWN');
    expect(commandLabel('x', 'lie_down', { side: 1 })).toBe('RIGHT DOWN');
    expect(commandLabel('x', 'nonsense')).toBe("THAT'LL DO");
    expect(commandLabel('x', 'battle_stations')).toBe('BATTLE STATIONS');
  });

  it('maps keys to pad commands with their modifiers', () => {
    expect(hotkey('ArrowLeft', false, false)).toEqual(['come_by', undefined]);
    expect(hotkey('ArrowLeft', true, false)).toEqual(['come_by_easy', undefined]);
    expect(hotkey('ArrowRight', false, true)).toEqual(['lie_down_right', undefined]);
    expect(hotkey('ArrowUp', true, true)).toEqual(['walk_on', 'bark']);
    expect(hotkey('ArrowUp', false, true)).toEqual(['walk_on', 'lean']);
    expect(hotkey('ArrowDown', true, true)).toEqual(['lie_down', undefined]);
    expect(hotkey('Enter', false, false)).toEqual(['that_ll_do', undefined]);
    expect(hotkey('x', false, false)).toBeNull();
  });

  it('colours the stress bar from calm green to alarm red', () => {
    expect(stressBar(0)).toEqual({ width: '0.0%', color: 'rgb(110,200,80)' });
    expect(stressBar(1)).toEqual({ width: '100.0%', color: 'rgb(255,30,80)' });
  });
});

describe('records', () => {
  it('tuning: only non-exempt settings count', () => {
    const p: Record<string, unknown> = { vMax: 90, sheepCount: 80, seed: 1, goal: { x: 1, y: 2 } };
    const snap = snapshotDefaults(p);
    p.sheepCount = 20;
    p.seed = 9;
    (p.goal as { x: number }).x = 5;
    expect(isTuned(snap, p)).toBe(false);
    p.vMax = 120;
    expect(isTuned(snap, p)).toBe(true);
  });

  it('keeps bests per course, history, band bests and the collection', () => {
    const kv = new MemKV();
    const r = new Records(kv, 'pasture-3d');
    const key = r.courseKey('course', 42, 'clusters', 80, 2);
    expect(key).toBe('pasture-3d|course|42|clusters|80|2');
    expect(r.bestFor(key)).toBeNull();
    r.writeBests({ [key]: { total: 100, rank: 'Farmhand', date: '2026-11-19' } });
    expect(r.bestFor(key)?.total).toBe(100);

    const now = new Date('2026-11-19T10:00:00Z');
    const first = r.record(run(), 80, bandOf(80, 20, 60), false, 50, now);
    expect(first.bandNew).toBe(true);
    expect(first.band).toBe('New large-flock best: 42 %');
    expect(first.firsts).toEqual(['Clean Sweep', 'no_rush', 'golden']);
    const second = r.record(run({ percent: 0.3, total: 4000 }), 80, 'large', false, 50, now);
    expect(second.bandNew).toBe(false);
    expect(second.band).toBe('large-flock best 42 %');
    expect(second.firsts).toEqual([]);
    expect(r.readCollection()).toEqual({ 'Clean Sweep': 2, no_rush: 2, golden: 2 });
    const hist = r.readHistory()!;
    expect(hist).toHaveLength(2);
    expect(hist[0]!.total).toBe(4000);
    expect(hist[1]!.grades).toEqual({ calm: 'A', flow: 'B', control: 'C', safety: 'A' });
  });

  it('a tuned run goes to the history only; the history is capped', () => {
    const r = new Records(new MemKV(), 'competition-3d');
    for (let i = 0; i < 5; i++) r.record(run({ total: i }), 8, 'small', true, 3);
    expect(r.readHistory()!.map((h) => h.total)).toEqual([4, 3, 2]);
    expect(r.readHistory()![0]!.tuned).toBe(true);
    expect(r.readBand()).toEqual({});
    expect(r.readCollection()).toEqual({});
  });

  it('a browser that refuses storage saves nothing and never throws', () => {
    for (const kv of [null, new BrokenKV()]) {
      const r = new Records(kv, 'assault-3d');
      expect(r.readBests()).toBeNull();
      expect(r.readHistory()).toBeNull();
      expect(r.writeBests({})).toBe(false);
      expect(r.record(run(), 80, 'large', false, 50)).toEqual({ firsts: [], band: '', bandNew: false });
    }
  });

  it('waves bands rank by points', () => {
    const r = new Records(new MemKV(), 'pasture-3d');
    const out = r.record(run({ mode: 'waves', total: 12000, percent: null, wave: 3 }), 10, 'small', false, 50);
    expect(out.band).toBe('New small-flock best: 12,000');
    expect(r.readHistory()![0]!.rank).toBe('3 waves');
  });
});
