import { describe, expect, it } from 'vitest';
import { COMMON, keyCommand, litFor, PADS, pressureOf } from './controls';
import { flankIcon } from './pad';
import { Preview } from './preview';
import { arcadeCommand, arcadeLevel, arcadePress, clock, commandLabel, dailySeed, esc, fmt, hotkey, litButtons, padCommand, pct, stressBar } from './format';
import { freshUrl } from './diag';
import { dogDoing, dogFacts, sheepCardHtml, sheepDoing, sheepFacts } from './sheep-card';
import { FRIENDS, FRIENDS_SHOWN } from '../game/sim/friends';
import { BIOS, castHtml, castList } from './cast';
import { beastGuide, CAST, FRIEND_CAST, gameGuide, guideHtml, sheepGuide } from './sheep-guide';
import { MODE_INFO, MODES, modeParams } from '../game/modes';
import { Session } from '../game/session';
import { SPECIAL_KINDS } from '../game/sim';
import { levelsOf, PREFS_DEFAULTS, PREFS_KEY, QUALITY, readPrefs, writePrefs } from './settings';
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
    expect(commandLabel('easy', 'walk_on', {})).toBe('WALK ON'); // the shove went 2026-11-21: a plain walk on from easy is a walk on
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
    expect(padCommand('walk_on', { command: 'easy' })).toBe('walk_on_drive'); // the full drive, not the arcold pad's push
    expect(commandLabel('easy', 'walk_on', { push: false })).toBe('WALK ON');
    expect(litButtons('come_by_easy')).toEqual(['come_by', 'easy']);
    expect(litButtons('lie_down_right')).toEqual(['away', 'lie_down']);
    expect(litButtons('walk_on')).toEqual(['walk_on']);
    expect(commandLabel('x', 'nonsense')).toBe("THAT'LL DO");
    expect(commandLabel('x', 'battle_stations')).toBe('BATTLE STATIONS');
  });

  it('arcade: one Easy and one Lie Down that follow the side the dog is on', () => {
    expect(arcadeCommand('easy', { command: 'come_by' })).toBe('come_by_easy');
    expect(arcadeCommand('easy', { command: 'away' })).toBe('away_easy');
    expect(arcadeCommand('easy', { command: 'walk_on' })).toBe('easy');
    expect(arcadeCommand('easy', { command: 'lie_down', lieSide: -1 })).toBe('come_by_easy'); // up off a lie down, to his side
    expect(arcadeCommand('easy', { command: 'lie_down', lieSide: 1 })).toBe('away_easy');
    expect(arcadeCommand('easy', { command: 'lie_down', lieSide: 0 })).toBe('easy');
    expect(arcadeCommand('lie_down', { command: 'come_by' })).toBe('lie_down_left');
    expect(arcadeCommand('lie_down', { command: 'away' })).toBe('lie_down_right');
    expect(arcadeCommand('lie_down', { command: 'easy' })).toBe('lie_down');
    expect(arcadeCommand('lie_down', { command: 'lie_down', lieSide: -1 })).toBe('lie_down_left'); // a repeat keeps his side
    expect(arcadeCommand('walk_on', { command: 'easy' })).toBe('walk_on'); // the arcold pad's walk on
    expect(arcadeCommand('come_by', { command: 'lie_down', lieSide: 1 })).toBe('come_by');
    expect(PADS['arcade'].controls.map((c) => c.cmd)).toEqual(['come_by', 'walk_on', 'away', 'easy', 'lie_down', 'stay_there']);
    expect(PADS['arcade'].areas).toEqual(['c0 c1 c2', 'c0 c1 c2', 'c3 c3 c5', 'c4 c4 c5']); // the top three two rows high; stay there right of easy and lie down
    expect(PADS['arcade'].noRecall).toBe(true);
    expect(litFor('arcade', { command: 'away', flankEasy: true })).toEqual(['away', 'easy']);
    expect(litFor('arcade', { command: 'lie_down', lieSide: -1 })).toEqual(['come_by', 'lie_down']);
    expect(litFor('arcade', { command: 'easy', steady: true })).toEqual(['easy']);
  });

  it('arcade: Easy goes on to steady, stay there is a button of its own, and any other command puts Easy back', () => {
    expect(arcadeLevel({ command: 'walk_on' })).toBe(0);
    expect(arcadeLevel({ command: 'easy' })).toBe(0); // his own easing (a stall, the end of a flank) is not the button's
    expect(arcadeLevel({ command: 'come_by', pace: 1 })).toBe(1);
    expect(arcadeLevel({ command: 'easy', pace: 2 })).toBe(2);
    expect(arcadeLevel({ command: 'stay_there' })).toBe(0);
    expect(arcadePress('easy', { command: 'come_by' })).toEqual({ send: 'come_by_easy', pace: 1, say: 'EASY' });
    expect(arcadePress('easy', { command: 'come_by', pace: 1 })).toEqual({ send: 'come_by_easy', pace: 2, say: 'STEADY' });
    expect(arcadePress('easy', { command: 'come_by', pace: 2 })).toEqual({ send: 'come_by_easy', pace: 2, say: 'STEADY' }); // it stays on steady
    expect(arcadePress('stay_there', { command: 'come_by', pace: 2 })).toEqual({ send: 'stay_there' });
    expect(arcadePress('easy', { command: 'stay_there' })).toEqual({ send: 'easy', pace: 1, say: 'EASY' });
    expect(arcadePress('easy', { command: 'walk_on' })).toEqual({ send: 'easy', pace: 1, say: 'EASY' });
    expect(arcadePress('easy', { command: 'easy', pace: 1 })).toEqual({ send: 'easy', pace: 2, say: 'STEADY' });
    expect(arcadePress('easy', { command: 'lie_down', lieSide: 1 })).toEqual({ send: 'away_easy', pace: 1, say: 'EASY' });
    expect(arcadePress('lie_down', { command: 'away', pace: 2 })).toEqual({ send: 'lie_down_right', say: 'LIE DOWN' });
    expect(arcadePress('walk_on', { command: 'easy', pace: 2 })).toEqual({ send: 'walk_on' });
    expect(litFor('arcade', { command: 'stay_there' })).toEqual(['stay_there']);
    expect(PADS['arcade'].easyFaces).toEqual(['easy', 'steady', 'steady']);
    // through the sim: half and a quarter of full pace, a stop, and any other command clears it
    const s = new Session('pasture', 7);
    const dog = s.sim.dog as { command: string; pace: number; flankEasy: boolean; vel: { x: number; y: number } };
    const give = (cmd: string) => { const p = arcadePress(cmd, dog); s.issue(p.send, undefined, p.pace); };
    const top = (secs: number) => { let v = 0; for (let i = 0; i < secs * 60; i++) { s.step(1 / 60); v = Math.max(v, Math.hypot(dog.vel.x, dog.vel.y)); } return v; };
    const vmax = (s.sim.p as { dogVMax: number }).dogVMax;
    give('come_by');
    expect(top(1)).toBeCloseTo(vmax, 3);
    give('easy');
    expect([dog.command, dog.flankEasy, dog.pace]).toEqual(['come_by', true, 1]);
    top(0.2);
    expect(top(0.5)).toBeCloseTo(vmax / 2, 3);
    give('easy');
    expect(dog.pace).toBe(2);
    top(0.2);
    expect(top(0.5)).toBeCloseTo(vmax / 4, 3);
    give('easy');
    expect([dog.command, dog.pace]).toEqual(['come_by', 2]);
    give('stay_there');
    expect([dog.command, dog.pace]).toEqual(['stay_there', 0]);
    top(0.5);
    expect(top(0.5)).toBeLessThan(1);
    give('away');
    expect([dog.command, dog.pace, arcadeLevel(dog)]).toEqual(['away', 0, 0]);
  });

  it('maps keys to pad commands with their modifiers', () => {
    expect(hotkey('ArrowLeft', false, false)).toEqual(['come_by', undefined]);
    expect(hotkey('ArrowLeft', true, false)).toEqual(['come_by_easy', undefined]);
    expect(hotkey('ArrowRight', false, true)).toEqual(['lie_down_right', undefined]);
    expect(hotkey('ArrowUp', true, true)).toEqual(['walk_on', 'bark']);
    expect(hotkey('ArrowUp', false, true)).toEqual(['walk_on', 'lean']);
    expect(hotkey('ArrowDown', false, false)).toEqual(['lie_down', undefined]);
    expect(hotkey('ArrowDown', true, false)).toEqual(['stand', undefined]);
    expect(hotkey('ArrowUp', true, false)).toEqual(['easy', undefined]);
    expect(hotkey('Enter', false, false)).toEqual(['that_ll_do', undefined]);
    expect(hotkey('x', false, false)).toBeNull();
  });

  it('turns the easy key into steady once the dog is on easy', () => {
    expect(keyCommand('easy', { command: 'walk_on' })).toBe('easy');
    expect(keyCommand('easy', { command: 'come_by' })).toBe('easy');
    expect(keyCommand('easy', { command: 'easy' })).toBe('steady');
    expect(keyCommand('easy', { command: 'away', flankEasy: true })).toBe('steady');
    expect(keyCommand('easy', { command: 'easy', steady: true })).toBe('steady');
    expect(keyCommand('easy', { command: 'lie_down' })).toBe('easy');
    expect(keyCommand('lie_down', { command: 'easy' })).toBe('lie_down');
    const keys = Object.fromEntries(PADS.shepherd.controls.map((c) => [c.cmd, c.keys]));
    expect(keys).toMatchObject({ steady: '⇧↑', stand: '⇧↓', get_out: 'J', get_back: 'K', look_back: 'L' });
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
  it('only a flank has a mark on its pad button: an arrow round the way the dog goes, come by clockwise and away the other way', () => {
    for (const pad of Object.values(PADS)) {
      for (const c of pad.controls) {
        const icon = flankIcon(c.cmd);
        if (c.cmd.startsWith('come_by')) expect(icon, c.cmd).toContain('class="flank cw"');
        else if (c.cmd.startsWith('away')) expect(icon, c.cmd).toContain('class="flank ccw"');
        else expect(icon, c.cmd).toBe('');
      }
    }
  });
  it('arcold is the three rows of three; shepherd carries every traditional command', () => {
    expect(PADS.arcold.controls.map((c) => c.cmd)).toEqual(['come_by', 'walk_on', 'away', 'come_by_easy', 'easy', 'away_easy', 'lie_down_left', 'lie_down', 'lie_down_right']);
    const shepherd = PADS.shepherd.controls.map((c) => c.cmd).concat(COMMON.map((c) => c.cmd));
    // sheepdog-training.com's ten, less stay there (off the pad 2026-11-20): come-bye, away, lie-down (stand), that'll do, walk-up, steady, get back, get out, look back
    for (const cmd of ['come_by', 'away', 'lie_down', 'stand', 'that_ll_do', 'walk_on', 'steady', 'get_back', 'get_out', 'look_back']) expect(shepherd).toContain(cmd);
    expect(shepherd).not.toContain('stay_there');
    expect(PADS.shepherd.controls.map((c) => c.cmd)).toEqual(['come_by', 'walk_on', 'away', 'easy', 'steady', 'stand', 'lie_down', 'get_out', 'get_back', 'look_back']); // the popup's order
    expect(PADS.shepherd.areas[1]).toBe('c3 c5 c6'); // the pressure row at rest: easy | stand | lie down
    expect(PADS.shepherd.controls.find((c) => c.cmd === 'steady')?.cell).toBe(PADS.shepherd.pressureCell); // steady stands where easy was
    for (const pad of Object.values(PADS)) {
      const areas = new Set(pad.areas.join(' ').split(' '));
      pad.controls.forEach((c, i) => {
        expect(areas.has(`c${c.cell ?? i}`)).toBe(true); // every button has a place in the grid
        expect(c.text.length).toBeGreaterThan(40);
      });
    }
  });

  it('lights one button on arcold, and the variant with its flank on shepherd', () => {
    const easyFlank = { command: 'come_by', flankEasy: true };
    expect(litFor('arcold', easyFlank)).toEqual(['come_by_easy']);
    expect(litFor('shepherd', easyFlank)).toEqual(['come_by', 'easy']);
    expect(litFor('arcold', { command: 'lie_down', lieSide: 1 })).toEqual(['lie_down_right']);
    expect(litFor('shepherd', { command: 'lie_down', lieSide: 1 })).toEqual(['away', 'lie_down']);
    expect(litFor('shepherd', { command: 'away', flankEasy: true, flankWide: true, steady: true })).toEqual(['away', 'steady']);
    expect(litFor('shepherd', { command: 'away', flankWide: true })).toEqual(['away', 'get_out']);
    expect(litFor('shepherd', { command: 'walk_on', work: new Set([1]), shove: { t: 0 } })).toEqual(['walk_on', 'look_back', 'shove']);
    expect(litFor('arcold', { command: 'walk_on', shove: { t: 0 } })).toEqual(['walk_on']); // no shove button: the command stays lit
    expect(litFor('shepherd', { command: 'walk_on' }, true)).toEqual(['battle_stations']);
  });

  it('the pressure row mirrors the dog: full pace, easy, steady, stopped', () => {
    expect(pressureOf({ command: 'that_ll_do' })).toBe(0);
    expect(pressureOf({ command: 'walk_on' })).toBe(0);
    expect(pressureOf({ command: 'come_by' })).toBe(0);
    expect(pressureOf({ command: 'easy' })).toBe(1); // given, or eased into by himself
    expect(pressureOf({ command: 'away', flankEasy: true })).toBe(1);
    expect(pressureOf({ command: 'easy', steady: true })).toBe(2);
    expect(pressureOf({ command: 'away', flankEasy: true, flankWide: true, steady: true })).toBe(2);
    for (const stop of ['lie_down', 'stand', 'stay_there']) expect(pressureOf({ command: stop })).toBe(3);
    expect(pressureOf({ command: 'easy' }, true)).toBe(0); // battle stations
    // on a real sim: easy, steady, a stop, then any other command clears it
    const pv = new Preview({ dog: 'behind', steps: [], secs: 1 });
    const sim = pv.sim;
    const level = () => pressureOf(sim.dog);
    sim.setCommand('walk_on');
    sim.setCommand('easy');
    expect(level()).toBe(1);
    sim.setCommand('steady');
    expect(level()).toBe(2);
    sim.setCommand('stand');
    expect(level()).toBe(3);
    sim.setCommand('lie_down');
    expect(level()).toBe(3);
    sim.setCommand('come_by');
    expect(level()).toBe(0);
    sim.setCommand('come_by', { easy: true });
    sim.setCommand('steady');
    expect(level()).toBe(2);
    sim.setCommand('get_out');
    expect(level()).toBe(0);
    sim.setCommand('easy');
    sim.setCommand('steady');
    sim.setCommand('get_back');
    expect([level(), sim.dog.command]).toEqual([0, 'walk_on']);
    sim.setCommand('easy');
    sim.setCommand('walk_on', { push: false }); // the shepherd pad's walk on: the drive, never the push
    expect([level(), sim.dog.command, sim.dog.impulse]).toEqual([0, 'walk_on', null]);
    sim.setCommand('easy');
    sim.setCommand('that_ll_do');
    expect(level()).toBe(0);
  });

  it('every control\'s animation plays its scene on a real sim and loops', () => {
    for (const c of [...PADS.arcold.controls, ...PADS.shepherd.controls, ...COMMON]) {
      expect(c.scene, c.name).toBeDefined(); // every control has one (owner 2026-11-21)
      if (!c.scene) continue;
      const pv = new Preview(c.scene);
      const seen = new Set<string>();
      const up = new Set<string>();
      let nipped = false, worked = false, wide = false, backed = false, steady = false;
      let took = false, these = false, split = false, bar = false, rings = 0, shots = 0, unshed = false;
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
        took ||= d.take >= 0;
        these ||= !!d.these;
        split ||= !!pv.sim.split?.open;
        bar ||= pv.sim.standoff?.phase === 'bar';
        rings = Math.max(rings, pv.sim.goldTurn ? pv.sim.goldTurn.cycle + 1 : 0);
        shots = Math.max(shots, pv.battle?.shots ?? 0);
        const offer = pv.offer().up;
        for (const id of offer) up.add(id);
        unshed ||= !pv.shed && (offer.includes('takeThese') || offer.includes('getIn'));
      }
      const d = pv.sim.dog;
      // the special buttons: each is offered as the page offers it, pressed, and does what its description says
      if (c.cmd === 'heel_nip') expect([bar, up.has('nip')], c.name).toEqual([true, true]); // the ram's stand-off game, not a loose nip
      if (c.cmd === 'take_this') expect([up.has('takeThis'), up.has('turn'), took], c.name).toEqual([true, true, true]);
      if (c.cmd === 'turn') expect([rings, took], c.name).toEqual([3, true]); // a black sheep: three rings, every one hit
      if (c.cmd === 'leave_it') expect([took, up.has('leaveIt'), d.take], c.name).toEqual([true, true, -1]);
      if (c.cmd === 'take_these') expect([up.has('takeThese'), these, !!d.these], c.name).toEqual([true, true, true]);
      if (c.cmd === 'get_in') expect([up.has('getIn'), split, up.has('takeThose'), !!d.these], c.name).toEqual([true, true, true, true]);
      if (c.cmd === 'leave_these') expect([these, up.has('leaveThese'), !!d.these], c.name).toEqual([true, true, false]);
      if (c.cmd === 'shedding') expect([these, unshed, pv.shed], c.name).toEqual([true, false, false]); // nothing is offered while it is off
      if (c.cmd === 'battle_stations') expect(shots, c.name).toBe(3);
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

describe('sheep guide', () => {
  it('has a card for the ewe and every special kind, in the field\'s colours and sizes', () => {
    const g = sheepGuide(modeParams('pasture', 1));
    expect(g.map((e) => e.id)).toEqual(['ewe', ...(SPECIAL_KINDS as { id: string }[]).map((k) => k.id)]);
    const by = Object.fromEntries(g.map((e) => [e.id, e]));
    expect(by.golden!.color).toBe('#f5c230');
    expect(by.lamb!.color).toBe(by.ewe!.color);
    expect(by.lamb!.size).toBeLessThan(1);
    expect(by.ram!.size).toBeGreaterThan(1);
    expect(by.golden!.worth).toBe('×5');
    expect(by.golden!.often).toBe('35% of courses, one at most');
    const html = guideHtml(modeParams('pasture', 1));
    expect(html.match(/<article/g)).toHaveLength(CAST.length + g.length + 1);
    expect(html.match(/<svg/g)).toHaveLength(CAST.length + g.length + 1);
    expect(FRIEND_CAST.map((f) => f.id)).toEqual(FRIENDS.map((f) => f.id)); // kept, one for each kind that has a friend
  });
  it('shows the gate friends nowhere (owner 2026-11-27): no card, no section, in the guide or the cast', () => {
    expect(FRIENDS_SHOWN).toBe(false);
    for (const html of [guideHtml(modeParams('pasture', 1)), guideHtml(modeParams('jerky', 1)), castHtml(modeParams('pasture', 1))]) {
      expect(html).not.toContain('At the gate');
      for (const f of FRIEND_CAST) expect(html).not.toContain(`kind ${f.id}"`);
      for (const f of FRIENDS) expect(html).not.toContain(`>${f.name}<`);
    }
  });
  it('the cast: the shepherd, Doug, every kind of sheep and the bull, each with a drawing and a bio', () => {
    const p = modeParams('pasture', 1);
    const list = castList(p);
    expect(list.map((e) => e.id)).toEqual(['shepherd', 'dog', 'ewe', ...(SPECIAL_KINDS as { id: string }[]).map((k) => k.id), 'bull']);
    expect(Object.keys(BIOS).sort()).toEqual(list.map((e) => e.id).sort());
    const html = castHtml(p);
    expect(html.match(/<article/g)).toHaveLength(list.length);
    expect(html.match(/<svg/g)).toHaveLength(list.length);
    expect(html).toContain('<h3>The Shepherd</h3>');
    expect(html).toContain('<h3>Doug</h3>');
    for (const bio of Object.values(BIOS)) expect(html).toContain(bio.replace(/&/g, '&amp;'));
    expect(html).not.toMatch(/dude/i);
  });
  it('a target game\'s popup is how that game is played, not the cast', () => {
    for (const [mode, kind] of [['golden', 'golden'], ['lamb', 'lamb'], ['black', 'black'], ['yearling', 'yearling']] as const) {
      const p = modeParams(mode, 1);
      const g = gameGuide(p, 5)!;
      expect(g.target.id).toBe(kind);
      expect(g.rules[0]).toContain('Take the five');
      expect(g.rules[1]).toContain('costs 10,000');
      expect(g.rules[2]).toMatch(/^To get a .* own, take (her|it)\.$/);
      expect(g.rules.length).toBe(kind === 'golden' ? 3 : 4); // the three rules, and a word on the kind where there is one
      const html = guideHtml(p, { title: 'The Game', count: 5 });
      expect(html).toContain('The Game: How to Play');
      expect(html.match(/<article/g)).toHaveLength(1); // the sheep it is after, and nobody else
      expect(html).not.toContain('The Shepherd');
      expect(html.match(/<li>/g)!.length).toBe(g.rules.length);
    }
    expect(gameGuide(modeParams('pasture', 1), 5)).toBeNull();
    expect(guideHtml(modeParams('pasture', 1), { title: 'Pasture', count: 0 })).toContain('Who Is on the Field');
    expect(guideHtml(modeParams('bell', 1), { title: 'Bell Town', count: 20 })).toContain('Who Is on the Field');
  });
  it('shows the shepherd and his dog Doug before any sheep', () => {
    const html = guideHtml(modeParams('competition', 1));
    const ids = [...html.matchAll(/<article class="kind (\w+)"/g)].map((m) => m[1]);
    expect(ids.slice(0, 3)).toEqual(['shepherd', 'dog', 'ewe']);
    expect(CAST.map((c) => c.name)).toEqual(['The Shepherd', 'Doug']);
    expect(html).not.toMatch(/dude/i);
    expect(CAST[1]!.text).toContain('A good dog, and he knows it.');
  });
  it('ends on the bulls, with no card for the wolves, and says where the bulls turn up', () => {
    const ids = [...guideHtml(modeParams('assault', 1)).matchAll(/<article class="kind (\w+)"/g)].map((m) => m[1]);
    expect(ids.at(-1)).toBe('bull');
    expect(ids).not.toContain('wolf');
    expect(beastGuide(modeParams('pasture', 1))[0]!.often).toBe('up to 3 on a field');
    expect(beastGuide(modeParams('competition', 1))[0]!.often).toBe('not on this course');
  });
  it('offers every mode, Assault too, and only Pasture on top', () => {
    expect(MODES.filter((m) => MODE_INFO[m].soon)).toEqual([]);
    expect(MODE_INFO.assault.go).toBe('play Assault →');
    expect(MODES.filter((m) => MODE_INFO[m].main)).toEqual(['pasture']);
    expect(MODE_INFO.pasture.blurb).not.toMatch(/camera/i);
  });
  it('says how many each mode carries', () => {
    expect(sheepGuide(modeParams('jerky', 1))[1]!.often).toBe('2–3 in every flock');
    expect(sheepGuide(modeParams('competition', 1))[1]!.often).toBe('not on this course');
    expect(sheepGuide(modeParams('golden', 1))[1]!.often).toBe('one in every group');
    expect(sheepGuide(modeParams('golden', 1))[2]!.often).toBe('not on this course');
  });
});

describe('sheep card', () => {
  const sim = () => new Session('jerky', 7).sim; // two or three of every kind
  const row = (f: { rows: { label: string; value: string }[] }, label: string) => f.rows.find((r) => r.label === label)?.value;
  it('says what one sheep is: its kind, number, boldness, stress, condition and group', () => {
    const s = sim();
    const i = s.sheep.findIndex((q: { kind: string }) => q.kind === 'golden');
    const f = sheepFacts(s, i)!;
    expect(f.name).toBe('Golden ewe');
    expect(f.sub).toBe(`sheep ${i + 1} of ${s.sheep.length}`);
    expect(row(f, 'boldness')).toBe(s.sheep[i].boldness.toFixed(2));
    expect(row(f, 'condition')).toBe('100%');
    expect(row(f, 'doing')).toBe('grazing');
    expect(row(f, 'group')).toMatch(/^\d+, \d+ sheep$/);
    expect(row(f, 'out now')).toBe(`PERFECT, ${(s.p.penPerfectPoints * s.p.goldenMult).toLocaleString('en-US')} pts`);
    expect(sheepFacts(s, 9999)).toBeNull();
  });
  it('pays what the sim would: a worked-up or worn sheep is worth less', () => {
    const s = sim();
    const i = s.sheep.findIndex((q: { kind: string }) => q.kind === 'ewe');
    Object.assign(s.sheep[i], { stress: 0.9, cond: 0.5 });
    expect(s.penTier(s.sheep[i])).toBe('rushed');
    expect(row(sheepFacts(s, i)!, 'out now')).toBe(`RUSHED, ${Math.round(s.p.penPoints * 0.5)} pts`);
  });
  it('ties a lamb to its mother, and says when a sheep was penned', () => {
    const s = sim();
    const l = s.sheep.findIndex((q: { kind: string }) => q.kind === 'lamb');
    const m = s.sheep[l].mother as number;
    expect(row(sheepFacts(s, l)!, 'mother')).toBe(`sheep ${m + 1}`);
    expect(row(sheepFacts(s, m)!, 'her lamb')).toBe(`sheep ${l + 1}`);
    Object.assign(s.sheep[m], { through: true, penT: 83 });
    const f = sheepFacts(s, m)!;
    expect(row(f, 'went out at')).toBe('1:23');
    expect(row(f, 'out now')).toBeUndefined();
  });
  it('the dog has a card too: what he is on, his pace, what he is working', () => {
    const s = sim();
    const f = dogFacts(s);
    expect(f.name).toBe('Doug');
    expect(row(f, 'doing')).toBe("that'll do");
    expect(row(f, 'pace')).toBe('still');
    expect(row(f, 'working')).toBe('the whole flock');
    expect(row(f, 'commands')).toBe('0');
    const g = s.sheep.findIndex((q: { kind: string }) => q.kind === 'golden');
    Object.assign(s.dog, { command: 'come_by', steady: true, vel: { x: s.p.dogVMax / 2, y: 0 }, take: g, work: new Set([s.sheep[g]]) });
    expect(dogDoing(s).text).toBe('come by, steady');
    expect(row(dogFacts(s), 'pace')).toBe('50% of flat out');
    expect(row(dogFacts(s), 'working')).toBe('one golden ewe');
    const html = sheepCardHtml(s, 'dog');
    expect(html).toContain('Doug');
    expect(html).toContain('head plain');
    expect(html).not.toContain('<svg');
  });
  it('names what the sheep is doing, worst first', () => {
    const base = { kind: 'ewe', boldness: 0.5, wanderer: false, group: 0, mother: -1, idle: true, stress: 0, stressAvg: 0, cond: 1, down: false, lost: false, through: false, penT: 0, panic: false, trot: false, trotFast: false, protest: 0, stand: false, defy: false, nipT: 0, yieldT: 0 };
    expect(sheepDoing(base).text).toBe('grazing');
    expect(sheepDoing({ ...base, idle: false }).text).toBe('alert, moving off the dog');
    expect(sheepDoing({ ...base, idle: false, trot: true, panic: true }).text).toBe('panicking');
    expect(sheepDoing({ ...base, down: true, panic: true }).text).toBe('injured, down');
  });
  it('draws the card with the kind\'s picture and a bar for each 0–1 value', () => {
    const s = sim();
    const html = sheepCardHtml(s, s.sheep.findIndex((q: { kind: string }) => q.kind === 'ram'));
    expect(html).toContain('Stubborn ram');
    expect(html.match(/<svg/g)).toHaveLength(1);
    expect(html.match(/class="bar"/g)).toHaveLength(4);
    expect(html).toContain('data-x');
  });
});

describe('settings', () => {
  it('starts with the defaults and keeps what the player set', () => {
    const kv = new MemKV();
    expect(readPrefs(kv)).toEqual(PREFS_DEFAULTS);
    expect(readPrefs(null)).toEqual(PREFS_DEFAULTS);
    const mine = { ...PREFS_DEFAULTS, volume: 40, muted: true, padSide: 'left' as const, quality: 'low' as const, vibrate: false };
    writePrefs(kv, mine);
    expect(readPrefs(kv)).toEqual(mine);
  });

  it('reads a damaged, partial or out-of-range value as something playable', () => {
    const kv = new MemKV();
    kv.setItem(PREFS_KEY, 'not json');
    expect(readPrefs(kv)).toEqual(PREFS_DEFAULTS);
    kv.setItem(PREFS_KEY, '{"volume":250,"voice":-3,"muted":"yes","quality":"ultra","padSide":"up"}');
    expect(readPrefs(kv)).toEqual({ ...PREFS_DEFAULTS, volume: 100, voice: 0 });
    kv.setItem(PREFS_KEY, '{"effects":30}');
    expect(readPrefs(kv)).toEqual({ ...PREFS_DEFAULTS, effects: 30 });
  });

  it('turns the sliders into gains: silent when muted or at 0, full at 100, a quarter at half way', () => {
    expect(levelsOf(PREFS_DEFAULTS)).toEqual({ master: 1, voice: 1, effects: 1 });
    const l = levelsOf({ ...PREFS_DEFAULTS, volume: 50, voice: 0, effects: 100 });
    expect(l.master).toBeCloseTo(0.25);
    expect([l.voice, l.effects]).toEqual([0, 1]);
    expect(levelsOf({ ...PREFS_DEFAULTS, volume: 80, voice: 50, muted: true })).toEqual({ master: 0, voice: 0.25, effects: 1 });
  });

  it('draws less at each lower quality, and nothing more than the phone budget at the highest', () => {
    expect(QUALITY.low.pixelRatio).toBeLessThan(QUALITY.medium.pixelRatio);
    expect(QUALITY.medium.pixelRatio).toBeLessThan(QUALITY.high.pixelRatio);
    expect(QUALITY.high.pixelRatio).toBe(2);
    expect([QUALITY.low.shadows, QUALITY.medium.shadows, QUALITY.high.shadows]).toEqual([false, true, true]);
  });
});

describe('hard refresh', () => {
  it('opens the same page under an address no cache has seen, keeping the mode and seed', () => {
    expect(freshUrl('https://example.test/web/sheep/index.html', 1000)).toBe('/web/sheep/index.html?v=rs');
    expect(freshUrl('https://example.test/web/sheep/index.html?mode=jerky&seed=7&v=old#x', 2000)).toBe('/web/sheep/index.html?mode=jerky&seed=7&v=1jk#x');
  });
});
