import { describe, expect, it } from 'vitest';
import { COMMON, litFor, PADS } from './controls';
import { Preview } from './preview';
import { clock, commandLabel, dailySeed, esc, fmt, hotkey, litButtons, padCommand, pct, stressBar } from './format';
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
  });

  it('sends the long Easy / Lie Down buttons as the variant of the flank the dog is on', () => {
    expect(padCommand('easy', { command: 'come_by' })).toBe('come_by_easy');
    expect(padCommand('easy', { command: 'away' })).toBe('away_easy');
    expect(padCommand('easy', { command: 'walk_on' })).toBe('easy');
    expect(padCommand('lie_down', { command: 'come_by' })).toBe('lie_down_left');
    expect(padCommand('lie_down', { command: 'away' })).toBe('lie_down_right');
    expect(padCommand('lie_down', { command: 'walk_on' })).toBe('lie_down');
    expect(padCommand('lie_down', { command: 'lie_down', lieSide: 1 })).toBe('lie_down_right'); // a repeat keeps his side
    expect(padCommand('walk_on', { command: 'come_by' })).toBe('walk_on');
    expect(litButtons('come_by_easy')).toEqual(['come_by', 'easy']);
    expect(litButtons('lie_down_right')).toEqual(['away', 'lie_down']);
    expect(litButtons('walk_on')).toEqual(['walk_on']);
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

describe('the two pads', () => {
  it('arcade is the three rows of three; shepherd carries every traditional command', () => {
    expect(PADS.arcade.controls.map((c) => c.cmd)).toEqual(['come_by', 'walk_on', 'away', 'come_by_easy', 'easy', 'away_easy', 'lie_down_left', 'lie_down', 'lie_down_right']);
    const shepherd = PADS.shepherd.controls.map((c) => c.cmd).concat(COMMON.map((c) => c.cmd));
    // sheepdog-training.com's ten: come-bye, away, lie-down (stand), that'll do, walk-up, steady, get back, get out, look back, stay there
    for (const cmd of ['come_by', 'away', 'lie_down', 'stand', 'that_ll_do', 'walk_on', 'steady', 'get_back', 'get_out', 'look_back', 'stay_there']) expect(shepherd).toContain(cmd);
    for (const pad of Object.values(PADS)) {
      const areas = new Set(pad.areas.join(' ').split(' '));
      pad.controls.forEach((c, i) => {
        expect(areas.has(`c${i}`)).toBe(true); // every button has a place in the grid
        expect(c.text.length).toBeGreaterThan(40);
      });
    }
  });

  it('lights one button on arcade, and the variant with its flank on shepherd', () => {
    const easyFlank = { command: 'come_by', flankEasy: true };
    expect(litFor('arcade', easyFlank)).toEqual(['come_by_easy']);
    expect(litFor('shepherd', easyFlank)).toEqual(['come_by', 'easy']);
    expect(litFor('arcade', { command: 'lie_down', lieSide: 1 })).toEqual(['lie_down_right']);
    expect(litFor('shepherd', { command: 'lie_down', lieSide: 1 })).toEqual(['away', 'lie_down']);
    expect(litFor('shepherd', { command: 'away', flankEasy: true, flankWide: true, steady: true })).toEqual(['away', 'steady']);
    expect(litFor('shepherd', { command: 'away', flankWide: true })).toEqual(['away', 'get_out']);
    expect(litFor('shepherd', { command: 'walk_on', work: new Set([1]), shove: { t: 0 } })).toEqual(['walk_on', 'look_back', 'shove']);
    expect(litFor('arcade', { command: 'walk_on', shove: { t: 0 } })).toEqual(['walk_on']); // no shove button: the command stays lit
    expect(litFor('shepherd', { command: 'walk_on' }, true)).toEqual(['battle_stations']);
  });

  it('every control\'s animation plays its scene on a real sim and loops', () => {
    for (const c of [...PADS.arcade.controls, ...PADS.shepherd.controls, ...COMMON]) {
      if (!c.scene) continue;
      const pv = new Preview(c.scene);
      const seen = new Set<string>();
      let nipped = false, worked = false, wide = false, backed = false, steady = false;
      const ticks = Math.round(c.scene.secs * 60);
      for (let i = 0; i < ticks - 1; i++) {
        pv.tick(1 / 60);
        const d = pv.sim.dog;
        seen.add(d.command);
        nipped ||= !!d.nip;
        worked ||= !!d.work;
        wide ||= !!d.flankWide;
        backed ||= !!d.back;
        steady ||= !!d.steady;
      }
      expect(pv.caption, c.name).not.toBe('');
      expect(pv.trail.length, c.name).toBeGreaterThan(10);
      const last = c.scene.steps[c.scene.steps.length - 1]![1];
      if (last === 'heel_nip') expect(nipped).toBe(true);
      else if (last === 'get_back') expect(backed).toBe(true);
      else if (last === 'get_out') expect(wide).toBe(true);
      else if (last === 'steady') expect(steady).toBe(true);
      else if (c.cmd === 'look_back') expect(worked).toBe(true);
      else if (last === 'stand' || last === 'stay_there' || last === 'that_ll_do') expect(seen.has(last), c.name).toBe(true);
      pv.tick(1 / 60);
      pv.tick(1 / 60);
      expect(pv.t).toBeLessThan(0.1); // looped
    }
  });
});
