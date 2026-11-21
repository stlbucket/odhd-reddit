import { describe, expect, it } from 'vitest';
import { MODE_INFO, MODE_KIND, MODES, modeParams, parseMode, type Mode } from '../modes';
import { Session } from '../session';
import { duelPose } from '../view/camera';
import { AutoHandler, buildParams, FlockSim, SETTINGS } from './index';

// The stand-off game (owner 2026-11-21): a ram standing the dog off starts a timing game on the heel nip.
const DT = 1 / 60;

/** A quiet course with one ram on his stand 38 px in front of a dog (inside his interaction radius) on a walk-on; the rest of the flock is parked far away. */
function duel(over: Record<string, unknown> = {}) {
  const p = buildParams(SETTINGS) as { standoffPeriod: number; standoffNipAt: number; standoffStompAt: number; standoffShow: number; standoffTimeout: number };
  Object.assign(p, { seed: 42, randomSeedOnLoad: false, sheepCount: 12, specials: false, driveGateMax: 0, sideObjectiveCount: 0, obstacleRandom: false, obstacleFreq: 0, bullMax: 0 }, over);
  const sim = new FlockSim(p);
  sim.step(DT);
  sim.sheep.forEach((q: any, j: number) => { q.pos = { x: 120 + j * 20, y: 110 }; q.vel = { x: 0, y: 0 }; });
  const ram = sim.sheep[0];
  Object.assign(ram, { kind: 'ram', pos: { x: 600, y: 400 }, stand: true, standCool: 0 });
  sim.setCommand('walk_on');
  Object.assign(sim.dog, { pos: { x: 562, y: 400 }, vel: { x: 0, y: 0 } });
  sim.step(DT);
  return { sim, ram, p };
}
/** Step until the bar reads between lo and hi (it must, within two sweeps). */
function barTo(sim: any, lo: number, hi: number) {
  for (let k = 0; k < 400; k++) {
    const v = sim.standoffValue();
    if (sim.standoff?.phase === 'bar' && v >= lo && v < hi) return v;
    sim.step(DT);
  }
  throw new Error(`the bar never read ${lo}–${hi}`);
}
const run = (sim: any, secs: number) => { for (let k = 0; k < Math.round(secs / DT); k++) sim.step(DT); };

describe('the stand-off game', () => {
  it('starts when a ram stands the dog off: the dog creeps in, the ram is rooted, the bar sweeps 0 → 100 → 0', () => {
    const { sim, ram, p } = duel();
    expect(sim.standoff).toMatchObject({ i: 0, phase: 'bar' });
    expect(sim.nipTarget()).toBe(0); // …but the pad's own button is the game's
    const dog0 = { ...sim.dog.pos };
    let peak = 0, low = 100;
    for (let k = 0; k < Math.round(p.standoffPeriod / DT); k++) {
      sim.step(DT);
      peak = Math.max(peak, sim.standoffValue());
      if (k > 60) low = Math.min(low, sim.standoffValue());
    }
    expect(peak).toBeGreaterThan(97);
    expect(low).toBeLessThan(5);
    run(sim, 2); // far past ramYieldWait: a walk-on held on him no longer settles it
    expect(ram.stand).toBe(true);
    expect(ram.yieldT).toBe(0);
    const crept = Math.hypot(sim.dog.pos.x - dog0.x, sim.dog.pos.y - dog0.y);
    expect(crept).toBeGreaterThan(15); // slowly: standoffCreep px/s, straight at him
    expect(crept).toBeLessThan(30);
    expect(Math.abs(sim.dog.pos.y - 400)).toBeLessThan(0.5);
    expect(sim.standoff.crouch).toBe(true);
    expect(Math.hypot(ram.pos.x - 600, ram.pos.y - 400)).toBeLessThan(1);
    expect(sim.dog.command).toBe('walk_on');
  });

  it('the dog creeps in crouched until he is a body length from the ram, then holds there standing', () => {
    const { sim, ram } = duel({ standoffTimeout: 60 });
    const L = (sim.p as { L: number }).L;
    run(sim, 12); // 38 px at 6 px/s is well under this
    expect(Math.hypot(sim.dog.pos.x - ram.pos.x, sim.dog.pos.y - ram.pos.y)).toBeCloseTo(L, 0);
    expect(sim.standoff).toMatchObject({ phase: 'bar', crouch: false });
    expect(Math.hypot(sim.dog.vel.x, sim.dog.vel.y)).toBeLessThan(0.5);
  });

  it('does not start until the ram is inside the interaction radius (a third of the pressure zone), and a dog nearer than three body lengths is put back to that', () => {
    const p = buildParams(SETTINGS) as { R_flee: number; L: number; standoffStartLens: number; interactionRadius: number };
    expect(p.interactionRadius).toBeCloseTo(p.R_flee / 3, 5);
    const far = duel();
    far.sim.standoff = null; far.sim.interaction = null; far.sim.standoffCool = 0;
    Object.assign(far.sim.dog, { pos: { x: 600 - p.interactionRadius - 5, y: 400 }, vel: { x: 0, y: 0 } });
    far.ram.stand = true;
    far.sim.updateStandoff(DT);
    expect(far.sim.standoff).toBeNull();
    expect(far.sim.interaction).toBeNull();
    expect(far.sim.nipTarget()).toBe(-1); // …and no quick nip on him from out there either
    far.sim.dog.pos = { x: 600 - p.interactionRadius + 2, y: 400 };
    far.sim.updateStandoff(DT);
    expect(far.sim.standoff).toMatchObject({ i: 0, phase: 'bar', crouch: true });
    expect(far.sim.interaction).toMatchObject({ i: 0, kind: 'ram' });
    expect(far.sim.dog.pos.x).toBeCloseTo(600 - p.interactionRadius + 2, 5); // not moved: he was further off than three lengths

    const near = duel();
    near.sim.standoff = null; near.sim.interaction = null; near.sim.standoffCool = 0;
    Object.assign(near.sim.dog, { pos: { x: 600, y: 400 - 10 }, vel: { x: 0, y: 30 } });
    near.ram.stand = true;
    near.sim.updateStandoff(DT);
    expect(near.sim.standoff).toMatchObject({ i: 0, phase: 'bar' });
    expect(near.sim.dog.pos.x).toBeCloseTo(600, 5); // straight back along the line he came in on
    expect(near.sim.dog.pos.y).toBeCloseTo(400 - p.standoffStartLens * p.L, 5);
    expect(near.sim.dog.vel).toEqual({ x: 0, y: 0 });
  });

  it('a press in the nip zone: the dog bites, the ram runs flat out, the game ends and leaves a gap', () => {
    const { sim, ram, p } = duel();
    const cmds = sim.run.commands;
    barTo(sim, p.standoffNipAt, 101);
    expect(sim.heelNip()).toBe(true);
    expect(sim.standoff.phase).toBe('nip');
    expect(sim.dog.nip).toMatchObject({ i: 0 });
    expect(sim.heelNip()).toBe(false); // one press per sweep
    expect(sim.run.commands - cmds).toBe(1);
    let bitten = false;
    for (let k = 0; k < 120 && !bitten; k++) { sim.step(DT); bitten = ram.nipT > 0; }
    expect(bitten).toBe(true);
    expect(ram.stand).toBe(false);
    run(sim, p.standoffShow + 0.1);
    expect(sim.standoff).toBeNull();
    expect(sim.standoffCool).toBeGreaterThan(0);
    expect(ram.pos.x - 600).toBeGreaterThan(40); // away from the dog
    ram.stand = true; // a ram standing in the gap is nobody's: no new game, no quick nip
    sim.step(DT);
    expect(sim.standoff).toBeNull();
    expect(sim.nipTarget()).toBe(-1);
  });

  it('a press in the stomp band is a near miss: the ram stands, the bar starts again', () => {
    const { sim, ram, p } = duel();
    barTo(sim, p.standoffStompAt, p.standoffNipAt);
    expect(sim.heelNip()).toBe(true);
    expect(sim.standoff).toMatchObject({ phase: 'stomp', stomps: 1 });
    expect(sim.dog.nip).toBeNull();
    run(sim, p.standoffShow + 0.05);
    expect(sim.standoff).toMatchObject({ phase: 'bar', stomps: 1 });
    expect(sim.standoffValue()).toBeLessThan(15);
    expect(ram.stand).toBe(true);
  });

  it('a press below that is a feint: the ram turns and trots off; so is no press at all', () => {
    const a = duel();
    barTo(a.sim, 20, a.p.standoffStompAt);
    expect(a.sim.heelNip()).toBe(true);
    expect(a.sim.standoff.phase).toBe('feint');
    expect(a.ram.stand).toBe(false);
    expect(a.ram.yieldT).toBeGreaterThan(0);
    run(a.sim, a.p.standoffShow + 1);
    expect(a.sim.standoff).toBeNull();
    expect(a.ram.pos.x - 600).toBeGreaterThan(20);
    expect(a.ram.nipT).toBe(0);

    const b = duel();
    const cmds = b.sim.run.commands;
    run(b.sim, b.p.standoffTimeout + 0.1);
    expect(b.sim.standoff?.phase).toBe('feint');
    expect(b.sim.run.commands).toBe(cmds); // nobody pressed
  });

  it('an ordinary sheep standing him off is still a plain heel nip, and standoffPeriod 0 turns the game off', () => {
    const { sim, ram } = duel({ standoffPeriod: 0 });
    expect(sim.standoff).toBeNull();
    expect(sim.heelNip()).toBe(true);
    expect(sim.dog.nip).toMatchObject({ i: 0 });
    const e = duel();
    e.sim.standoff = null; e.sim.interaction = null; e.ram.kind = 'ewe'; e.ram.stand = true;
    e.sim.step(DT);
    expect(e.sim.standoff).toBeNull();
    expect(e.sim.nipTarget()).toBe(0);
    expect(ram.kind).toBe('ram');
  });

  it('the demo handler times the nip', () => {
    const { sim, ram } = duel();
    const auto = new AutoHandler(undefined);
    let bitten = false;
    for (let k = 0; k < 300 && !bitten; k++) {
      if (sim.standoff) auto.step(sim, DT);
      sim.step(DT);
      bitten = ram.nipT > 0;
    }
    expect(bitten).toBe(true);
  });
});

describe('the interaction radius', () => {
  const KINDS = ['golden', 'lamb', 'black', 'bell', 'yearling'];
  /** duel(), but the sheep in front of the dog is `kind`, not standing, and the dog is `gap` px from it. */
  function meet(kind: string, gap: number) {
    const m = duel();
    m.sim.standoff = null; m.sim.interaction = null; m.sim.standoffCool = 0;
    Object.assign(m.ram, { kind, stand: false, defy: false });
    Object.assign(m.sim.dog, { pos: { x: 600 - gap, y: 400 }, vel: { x: 0, y: 0 } });
    return { sim: m.sim, sheep: m.ram, p: m.sim.p as { interactionRadius: number; interactionHold: number; standoffGap: number } };
  }

  it('every special kind inside it triggers an interaction: rooted, the dog holds, no bar, and it ends after the hold', () => {
    for (const kind of KINDS) {
      const out = meet(kind, 45);
      out.sim.step(DT);
      expect(out.sim.interaction).toBeNull(); // outside the radius: nothing

      const { sim, sheep, p } = meet(kind, 38);
      sim.step(DT);
      expect(sim.interaction).toMatchObject({ i: 0, kind });
      expect(sim.standoff).toBeNull(); // the bar game is the ram's
      expect(sheep.stand).toBe(true);
      expect(sim.nipTarget()).toBe(-1);
      expect(sim.heelNip()).toBe(false);
      const dog0 = { ...sim.dog.pos };
      run(sim, p.interactionHold - 0.1);
      expect(sim.interaction).toMatchObject({ i: 0, kind });
      expect(Math.hypot(sheep.pos.x - 600, sheep.pos.y - 400)).toBeLessThan(1);
      expect(Math.hypot(sim.dog.pos.x - dog0.x, sim.dog.pos.y - dog0.y)).toBeLessThan(1);
      run(sim, 0.2);
      expect(sim.interaction).toBeNull();
      expect(sheep.stand).toBe(false);
      expect(sim.dog.command).toBe('walk_on');
    }
  });

  it('a sheep that has had its interaction triggers no other until it has been outside the radius', () => {
    const { sim, sheep, p } = meet('golden', 38);
    sim.step(DT);
    for (let k = 0; k < 600 && sim.interaction; k++) sim.step(DT);
    expect(sim.interaction).toBeNull();
    expect(sheep.met).toBe(true);
    const park = (gap: number) => { Object.assign(sheep, { pos: { x: 600, y: 400 }, vel: { x: 0, y: 0 } }); Object.assign(sim.dog, { pos: { x: 600 - gap, y: 400 }, vel: { x: 0, y: 0 } }); };
    for (let k = 0; k < Math.round((p.standoffGap + 1) / DT); k++) { park(30); sim.updateStandoff(DT); }
    expect(sim.interaction).toBeNull(); // still inside: nothing new
    park(p.interactionRadius + 10); sim.updateStandoff(DT);
    expect(sheep.met).toBe(false);
    park(30); sim.updateStandoff(DT);
    expect(sim.interaction).toMatchObject({ i: 0, kind: 'golden' });
  });

  it('an ordinary ewe triggers nothing', () => {
    const { sim } = meet('ewe', 20);
    sim.step(DT);
    expect(sim.interaction).toBeNull();
  });
});

describe('standoff city', () => {
  it('is the pasture with twenty rams and nothing else, the same for a seed', () => {
    expect(parseMode('standoff')).toBe('standoff');
    expect(modeParams('standoff', 7)).toMatchObject({ sheepCount: 20, flockKind: 'ram', driveGateMax: 0 });
    const kinds = (s: Session) => (s.sim.sheep as { kind: string; pos: { x: number } }[]).map((q) => `${q.kind}@${q.pos.x.toFixed(2)}`).join();
    const s = new Session('standoff', 42);
    expect(s.sim.sheep.length).toBe(20);
    expect((s.sim.sheep as { kind: string }[]).every((q) => q.kind === 'ram')).toBe(true);
    expect(kinds(s)).toBe(kinds(new Session('standoff', 42)));
  });

  it('every ram is a loner: alone in his group at the start, and still a loner once he has settled again', () => {
    const s = new Session('standoff', 42);
    const rams = s.sim.sheep as { group: number; wanderer: boolean }[];
    expect(new Set(rams.map((q) => q.group)).size).toBe(20);
    expect(rams.every((q) => q.wanderer)).toBe(true);
    s.setDemo(true);
    s.runTicks(60 * 30);
    expect(rams.every((q) => q.wanderer)).toBe(true);
  });

  it('a demo run meets stand-offs and still pens rams, tick for tick the same twice', () => {
    const play = () => {
      const s = new Session('standoff', 42);
      s.setDemo(true);
      let games = 0, was: unknown = null;
      for (let k = 0; k < 60 * 240 && !s.sim.run.finished; k++) {
        s.runTicks(1);
        if (s.sim.standoff && s.sim.standoff !== was) games++;
        was = s.sim.standoff;
      }
      return { games, penned: s.sim.score().penned, tick: s.tick, dog: s.state().dog };
    };
    const a = play();
    expect(a.games).toBeGreaterThan(12); // four minutes: 21 now a game starts only inside the interaction radius (40 px); 71 when it started anywhere in the pressure zone (120 px)
    expect(a.penned).toBeGreaterThan(0);
    expect(play()).toEqual(a);
  }, 120_000);
});

describe('the one-kind games', () => {
  it('every special kind has a mode whose flock of twenty is all that kind (lambs: ten ewes, a lamb beside each), the same for a seed', () => {
    expect(Object.values(MODE_KIND).sort()).toEqual(['bell', 'black', 'golden', 'lamb', 'ram', 'yearling']);
    for (const [mode, kind] of Object.entries(MODE_KIND) as [Mode, string][]) {
      expect(parseMode(mode)).toBe(mode);
      expect(MODE_INFO[mode].main).toBeFalsy();
      const sheep = new Session(mode, 42).sim.sheep as { kind: string; mother: number; pos: { x: number; y: number } }[];
      expect(sheep.length).toBe(20);
      if (kind === 'lamb') {
        expect(sheep.filter((q) => q.kind === 'lamb').length).toBe(10);
        for (const q of sheep.filter((x) => x.kind === 'lamb')) {
          const mum = sheep[q.mother]!;
          expect(mum.kind).toBe('ewe');
          expect(Math.hypot(q.pos.x - mum.pos.x, q.pos.y - mum.pos.y)).toBeLessThan(40);
        }
      } else expect(sheep.every((q) => q.kind === kind)).toBe(true);
      const again = new Session(mode, 42).sim.sheep as typeof sheep;
      expect(again.map((q) => `${q.kind}@${q.pos.x.toFixed(2)}`)).toEqual(sheep.map((q) => `${q.kind}@${q.pos.x.toFixed(2)}`));
      const s = new Session(mode, 42);
      s.setDemo(true);
      s.runTicks(600); // plays without a throw
      expect(s.tick).toBe(600);
    }
  });

  it('the start menu has two main games', () => {
    expect(MODES.filter((m) => MODE_INFO[m].main)).toEqual(['pasture', 'competition']);
  });
});

describe('the stand-off close-up', () => {
  it('looks at the middle of the pair from the side, and stands further back on a narrow screen', () => {
    const d = { a: { x: 500, y: 400 }, b: { x: 560, y: 400 } };
    const wide = duelPose(d, 1, 45, 16 / 9);
    expect(wide.target).toEqual([530, 7, 400]);
    expect(wide.pos[0]).toBeCloseTo(530);
    expect(wide.pos[2]).toBeGreaterThan(400);
    expect(duelPose(d, -1, 45, 16 / 9).pos[2]).toBeLessThan(400);
    const dist = (p: { pos: number[] }) => Math.hypot(p.pos[0]! - 530, p.pos[1]! - 7, p.pos[2]! - 400);
    expect(dist(wide)).toBeGreaterThan(60);
    expect(dist(wide)).toBeLessThan(140);
    expect(dist(duelPose(d, 1, 45, 9 / 16))).toBeGreaterThan(dist(wide));
  });
});
