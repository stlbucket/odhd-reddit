import { friendFor } from './friends';
import { describe, expect, it } from 'vitest';
import { GOLD_RUSH_GROUPS, KIND_MIXED, MODE_INFO, MODE_TARGET, MODE_KIND, MODES, modeParams, parseMode, type Mode } from '../modes';
import { Session } from '../session';
import { duelPose, topShotPose } from '../view/camera';
import { AutoHandler, buildParams, FlockSim, SETTINGS } from './index';

// The stand-off game (owner 2026-11-21): a ram standing the dog off starts a timing game on the heel nip.
const DT = 1 / 60;

/** A quiet course with one ram on his stand 38 px in front of a dog (inside his interaction radius) on a walk-on; the rest of the flock is parked far away. He is of average boldness and his stress does not drive the bar, unless `over` says otherwise (`boldness`, `standoffStressSpeed`). */
function duel(over: Record<string, unknown> = {}) {
  const p = buildParams(SETTINGS) as { standoffPeriod: number; standoffNipAt: number; standoffStompAt: number; standoffShow: number; standoffTimeout: number };
  Object.assign(p, { seed: 42, randomSeedOnLoad: false, sheepCount: 12, specials: false, driveGateMax: 0, sideObjectiveCount: 0, obstacleRandom: false, obstacleFreq: 0, bullMax: 0, standoffStressSpeed: 0 }, over);
  const sim = new FlockSim(p);
  sim.step(DT);
  sim.sheep.forEach((q: any, j: number) => { q.pos = { x: 120 + j * 20, y: 110 }; q.vel = { x: 0, y: 0 }; });
  const ram = sim.sheep[0];
  Object.assign(ram, { kind: 'ram', pos: { x: 600, y: 400 }, stand: true, standCool: 0, boldness: (over.boldness as number | undefined) ?? (p as unknown as { boldMean: number }).boldMean });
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
  it('a bolder ram has a wider stomp band from the start, and it reaches the auto-stomp point sooner', () => {
    const meek = duel({ boldness: 0 });
    const mean = duel();
    const bold = duel({ boldness: 0.8 });
    expect(mean.sim.standoff.stompAt).toBeGreaterThan(74); // 75: the bar as set
    expect(bold.sim.standoff.stompAt).toBeLessThan(66); // 95 − 20 × 1.5
    expect(bold.sim.standoff.stompAt).toBeGreaterThan(64);
    expect(meek.sim.standoff.stompAt).toBeGreaterThan(80); // 95 − 20 × 0.7
    const stompsAt = (d: ReturnType<typeof duel>) => {
      for (let k = 0; k < 1200; k++) {
        if (d.sim.standoff?.phase === 'stomp') return k * DT;
        d.sim.step(DT);
      }
      throw new Error('no stomp');
    };
    const tBold = stompsAt(bold);
    const tMean = stompsAt(mean);
    const tMeek = stompsAt(duel({ boldness: 0, standoffTimeout: 60 }));
    expect(tBold).toBeLessThan(tMean - 0.3); // a narrower way to go, half as fast again
    expect(tMeek).toBeGreaterThan(tMean + 0.3);
    expect(duel({ boldness: 0.8, standoffBold: 0 }).sim.standoff.stompAt).toBeGreaterThan(74); // the effect turned off
  });
  it('a stressed ram\'s bar sweeps faster', () => {
    const sweep = (d: ReturnType<typeof duel>, stress: number) => {
      const t0 = d.sim.standoff.t;
      for (let k = 0; k < 30; k++) {
        d.sim.step(DT);
        d.ram.stress = stress; // held for the next tick's sweep
      }
      return d.sim.standoff.t - t0;
    };
    const calm = sweep(duel({ standoffStressSpeed: 1 }), 0);
    const half = sweep(duel({ standoffStressSpeed: 1 }), 0.5);
    const full = sweep(duel({ standoffStressSpeed: 1 }), 5); // capped at 1
    expect(half).toBeGreaterThan(calm * 1.3);
    expect(full).toBeGreaterThan(half * 1.2);
    expect(full).toBeLessThan(30 * DT * 2 + 1e-6);
    expect(sweep(duel(), 1)).toBeCloseTo(calm, 1); // standoffStressSpeed 0: his stress does nothing
  });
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

  it('the dog creeps in crouched until he is about 17 px from the ram, then holds there still crouched; the stomp band grows from 75 to 50 as he does, the nip band stays 5 wide', () => {
    const { sim, ram } = duel({ standoffTimeout: 60 });
    const q = sim.p as { standoffNipAt: number; standoffStompAt: number; standoffStompNear: number };
    expect([q.standoffNipAt, q.standoffStompAt, q.standoffStompNear]).toEqual([95, 75, 50]);
    expect(sim.standoff.stompAt).toBeGreaterThan(74);
    expect(sim.standoffZone(80)).toBe('stomp');
    expect(sim.standoffZone(60)).toBe('feint');
    run(sim, 2.5);
    expect(sim.standoff.stompAt).toBeGreaterThan(55); // part of the way in
    expect(sim.standoff.stompAt).toBeLessThan(70);
    const gapNow = () => Math.hypot(sim.dog.pos.x - ram.pos.x, sim.dog.pos.y - ram.pos.y);
    for (let k = 0; k < 600 && !sim.standoff.there; k++) sim.step(DT); // 38 px at 6 px/s
    const gap = gapNow();
    expect(gap).toBeGreaterThan(16.5);
    expect(gap).toBeLessThan(18);
    expect(sim.standoff).toMatchObject({ phase: 'bar', crouch: true });
    expect(sim.standoff.stompAt).toBeGreaterThan(49); // the tick he arrives on, the rush has begun
    expect(sim.standoff.stompAt).toBeLessThanOrEqual(50);
    expect(sim.standoffZone(60)).toBe('stomp'); // was a feint from further off
    expect(sim.standoffZone(49)).toBe('feint');
    expect(sim.standoffZone(94)).toBe('stomp');
    expect(sim.standoffZone(95)).toBe('nip');
    // once he is there the stomp band rushes on down to 10: with no press, the ram stomps
    const pts = sim.points;
    run(sim, 0.5);
    expect(sim.standoff).toMatchObject({ phase: 'bar', crouch: true });
    expect(sim.standoff.stompAt).toBeGreaterThan(25);
    expect(sim.standoff.stompAt).toBeLessThan(35);
    expect(sim.standoffZone(40)).toBe('stomp');
    expect(Math.abs(gapNow() - gap)).toBeLessThan(0.6);
    expect(Math.hypot(sim.dog.vel.x, sim.dog.vel.y)).toBeLessThan(0.5); // holding there
    run(sim, 0.6);
    expect(sim.standoff).toMatchObject({ phase: 'stomp', stomps: 1 });
    expect(sim.points - pts).toBe(-10000);
  });

  it('the ram\'s own start: inside half the pressure radius, the dog closes quickly to three body lengths and the bar starts there; a dog nearer than that is put back to it', () => {
    const p = buildParams(SETTINGS) as { R_flee: number; L: number; standoffStartLens: number; interactionRadius: number };
    expect(p.interactionRadius).toBeCloseTo(p.R_flee / 3, 5);
    const far = duel();
    far.sim.standoff = null; far.sim.interaction = null; far.sim.standoffCool = 0;
    Object.assign(far.sim.dog, { pos: { x: 600 - p.R_flee / 2 - 5, y: 400 }, vel: { x: 0, y: 0 } });
    far.ram.stand = true;
    far.sim.updateStandoff(DT);
    expect(far.sim.standoff).toBeNull();
    expect(far.sim.interaction).toBeNull();
    expect(far.sim.nipTarget()).toBe(-1); // …and no quick nip on him from out there either
    far.sim.dog.pos = { x: 600 - p.R_flee / 2 + 2, y: 400 }; // 58 px: inside half the pressure radius, well outside the interaction radius
    far.sim.updateStandoff(DT);
    expect(far.sim.standoff).toMatchObject({ i: 0, phase: 'close', crouch: false }); // no bar yet: he closes first
    expect(far.sim.interaction).toMatchObject({ i: 0, kind: 'ram' });
    expect(far.sim.heelNip()).toBe(false); // nothing to press yet
    let k = 0;
    for (; k < 300 && far.sim.standoff.phase === 'close'; k++) far.sim.step(DT);
    expect(k * DT).toBeLessThan(0.6); // quickly
    expect(far.sim.standoff).toMatchObject({ phase: 'bar', crouch: true });
    expect(Math.hypot(far.sim.dog.pos.x - far.ram.pos.x, far.sim.dog.pos.y - far.ram.pos.y)).toBeLessThanOrEqual(p.standoffStartLens * p.L + 1); // within three sheep lengths
    expect(Math.hypot(far.ram.pos.x - 600, far.ram.pos.y - 400)).toBeLessThan(1); // the ram held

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

  it('a press in the nip zone: the dog bites, the ram is sent off, the game ends and leaves a gap', () => {
    const { sim, ram, p } = duel();
    const cmds = sim.run.commands, pts = sim.points;
    barTo(sim, p.standoffNipAt, 101);
    expect(sim.heelNip()).toBe(true);
    expect(sim.standoff.phase).toBe('nip');
    expect(sim.points).toBe(pts); // paid when the bite lands
    expect(sim.dog.nip).toMatchObject({ i: 0 });
    expect(sim.heelNip()).toBe(false); // one press per sweep
    expect(sim.run.commands - cmds).toBe(1);
    let bitten = false;
    for (let k = 0; k < 120 && !bitten; k++) { sim.step(DT); bitten = ram.offV > 0; }
    expect(bitten).toBe(true);
    expect(sim.points - pts).toBe(5000);
    expect(sim.score().lines.find((l: { key: string }) => l.key === 'standoff')).toMatchObject({ points: 5000 });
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

  it('a press in the stomp band is a near miss: the dog backs off 20 px past the radius, walks back on, and the ram stands him off again (80%) or bolts (20%)', () => {
    const q = buildParams(SETTINGS) as { interactionRadius: number; standoffBackoff: number; standoffRematch: number };
    expect([q.standoffBackoff, q.standoffRematch]).toEqual([20, 0.8]);
    const stomp = (over: Record<string, unknown>) => {
      const d = duel(over);
      const pts = d.sim.points;
      barTo(d.sim, d.p.standoffStompAt, d.p.standoffNipAt);
      expect(d.sim.heelNip()).toBe(true);
      expect(d.sim.standoff).toMatchObject({ phase: 'stomp', stomps: 1, crouch: false });
      expect(d.sim.points - pts).toBe(-10000);
      expect(d.sim.dog.nip).toBeNull();
      const gap = () => Math.hypot(d.sim.dog.pos.x - d.ram.pos.x, d.sim.dog.pos.y - d.ram.pos.y);
      let far = 0;
      for (let k = 0; k < 600 && d.sim.standoff?.phase === 'stomp'; k++) { d.sim.step(DT); far = Math.max(far, gap()); }
      expect(far).toBeGreaterThan(q.interactionRadius + q.standoffBackoff - 2); // off him, out past the radius
      expect(far).toBeLessThan(q.interactionRadius + q.standoffBackoff + 2);
      expect(d.sim.standoff.phase).toBe('walk');
      expect(d.ram.stand).toBe(true);
      expect(d.sim.heelNip()).toBe(false); // nothing to press while he walks back on
      for (let k = 0; k < 600 && d.sim.standoff?.phase === 'walk'; k++) d.sim.step(DT);
      expect(gap()).toBeLessThan(q.interactionRadius + 0.5); // straight back on to him, to the radius
      expect(gap()).toBeGreaterThan(q.interactionRadius - 3);
      return d;
    };
    const again = stomp({ standoffRematch: 1 });
    expect(again.sim.standoff).toMatchObject({ phase: 'bar', stomps: 1, crouch: true, there: false });
    expect(again.sim.standoff.stompAt).toBeGreaterThan(74); // a new bar
    expect(again.ram.stand).toBe(true);

    const bolt = stomp({ standoffRematch: 0 });
    expect(bolt.sim.standoff.phase).toBe('bolt');
    expect(bolt.ram.stand).toBe(false);
    const pts = bolt.sim.points;
    run(bolt.sim, bolt.p.standoffShow + 0.6);
    expect(bolt.sim.standoff).toBeNull();
    expect(bolt.sim.interaction).toBeNull();
    expect(bolt.ram.pos.x - 600).toBeGreaterThan(40); // flat out away from the dog
    expect(bolt.sim.points).toBe(pts); // un-nipped: no points either way
    expect(bolt.sim.dog.command).toBe('stay_there'); // after a stand-off he stays there (owner 2026-11-25), and it is not counted as a command
  });

  it('the stomp: the ram rears up, jumps 10 px at the dog and lands on all four while the dog gets off him', () => {
    const q = buildParams(SETTINGS) as { standoffStompJump: number; standoffStompJumpT: number };
    expect([q.standoffStompJump, q.standoffStompJumpT]).toEqual([10, 0.6]);
    const { sim, ram, p } = duel();
    barTo(sim, p.standoffStompAt, p.standoffNipAt);
    const from = { ...ram.pos }, dogX = sim.dog.pos.x;
    expect(sim.heelNip()).toBe(true);
    let up = 0, gapMin = Infinity, movedWhenUp = -1;
    for (let k = 0; k < Math.round(q.standoffStompJumpT / DT) + 2; k++) {
      sim.step(DT);
      const so = sim.standoff;
      if (so.rear > up) { up = so.rear; if (up > 0.99 && movedWhenUp < 0) movedWhenUp = from.x - ram.pos.x; }
      gapMin = Math.min(gapMin, Math.hypot(sim.dog.pos.x - ram.pos.x, sim.dog.pos.y - ram.pos.y));
    }
    expect(up).toBeGreaterThan(0.99); // right up on his hind legs…
    expect(movedWhenUp).toBeLessThan(1); // …before he leaves the ground
    expect(from.x - ram.pos.x).toBeCloseTo(10, 5); // at the dog (he is on the −x side)
    expect(Math.abs(ram.pos.y - from.y)).toBeLessThan(0.01);
    expect(sim.standoff).toMatchObject({ phase: 'stomp', rear: 0, hop: 1 }); // down on all four
    expect(sim.dog.pos.x).toBeLessThan(dogX - 10); // the dog is getting off him meanwhile
    expect(gapMin).toBeGreaterThan(8); // a near miss: he never lands on the dog
    run(sim, 1);
    expect(from.x - ram.pos.x).toBeCloseTo(10, 5); // and he stays where he landed
  });

  it('each bar starts at a random point of its sweep; with standoffRandomStart off it starts at 0', () => {
    const starts = [1, 2, 3, 4, 5, 6].map((seed) => duel({ seed }).sim.standoffValue());
    expect(new Set(starts.map((v) => Math.round(v))).size).toBeGreaterThan(3);
    expect(Math.max(...starts) - Math.min(...starts)).toBeGreaterThan(25);
    expect(duel({ seed: 3 }).sim.standoffValue()).toBe(starts[2]); // the same seed, the same start
    expect(duel({ standoffRandomStart: false }).sim.standoffValue()).toBeLessThan(2);
  });

  it('how he goes: a nip once the band is rushing is a bolt, an early nip a fast trot, a feint a slow trot; each dies away fast and halves his boldness', () => {
    const go = (when: 'early' | 'late' | 'feint') => {
      const { sim, ram } = duel({ standoffStompRush: 0 }); // the band does not rush on to the auto-stomp, so the press can wait
      const pp = sim.p as { vMax: number; panicMult: number; trotSpeedMult: number; trotSlowSpeed: number; walkSpeed: number };
      const bold0 = ram.boldness;
      if (when === 'late') for (let k = 0; k < 900 && !sim.standoff.there; k++) sim.step(DT);
      expect(sim.standoff.there).toBe(when === 'late'); // there: the dog has crept all the way in, where the band starts its rush
      if (when === 'feint') barTo(sim, 5, 30); else barTo(sim, 96, 101);
      expect(sim.heelNip()).toBe(true);
      let top = 0, secs = 0, started = false;
      for (let k = 0; k < 600; k++) {
        sim.step(DT);
        if (ram.offV > 0) started = true;
        else if (started) break;
        if (started) { secs += DT; top = Math.max(top, Math.hypot(ram.vel.x, ram.vel.y)); }
      }
      expect(started).toBe(true);
      expect(ram.offV).toBe(0); // it is over
      expect(ram.boldness).toBeCloseTo(bold0 / 2, 9);
      return { top, secs, pp, moved: ram.pos.x - 600 };
    };
    const kindOf = (when: 'early' | 'late' | 'feint') => {
      const { sim, ram } = duel({ standoffStompRush: 0 });
      if (when === 'late') for (let k = 0; k < 900 && !sim.standoff.there; k++) sim.step(DT);
      if (when === 'feint') barTo(sim, 5, 30); else barTo(sim, 96, 101);
      sim.heelNip();
      for (let k = 0; k < 300 && !(ram.offV > 0); k++) sim.step(DT);
      return ram.offKind;
    };
    expect([kindOf('late'), kindOf('early'), kindOf('feint')]).toEqual(['bolt', 'fast', 'slow']);
    const bolt = go('late'), fast = go('early'), slow = go('feint');
    expect(bolt.top).toBeGreaterThan(fast.top + 5); // the panic sprint
    expect(fast.top).toBeGreaterThan(slow.top + 5); // the full trot against the slow trot
    expect(slow.top).toBeGreaterThan(bolt.pp.walkSpeed); // still a trot
    for (const r of [bolt, fast, slow]) {
      expect(r.secs).toBeLessThan(1.6); // rapid: a second or so
      expect(r.moved).toBeGreaterThan(15); // away from the dog (he is west of him)
    }
  });

  it('a press below that is a feint: the ram turns and trots off; so is no press at all', () => {
    const a = duel();
    const pts = a.sim.points;
    barTo(a.sim, 20, 45);
    expect(a.sim.heelNip()).toBe(true);
    expect(a.sim.standoff.phase).toBe('feint');
    expect(a.sim.points - pts).toBe(-1000);
    expect(a.ram.stand).toBe(false);
    expect(a.ram.offKind).toBe('slow'); // a slow trot that dies away
    expect(a.ram.yieldT).toBe(0);
    run(a.sim, a.p.standoffShow + 1);
    expect(a.sim.standoff).toBeNull();
    expect(a.ram.pos.x - 600).toBeGreaterThan(20);
    expect(a.ram.nipT).toBe(0);

    const b = duel({ standoffStompRush: 0 }); // the stomp band left where it is: nothing happens until the timeout
    const cmds = b.sim.run.commands;
    run(b.sim, b.p.standoffTimeout + 0.1);
    expect(b.sim.standoff?.phase).toBe('feint');
    expect(b.sim.run.commands).toBe(cmds); // nobody pressed
    expect(b.sim.points).toBe(-1000);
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
      bitten = ram.offV > 0;
    }
    expect(bitten).toBe(true);
  });
});

describe('the interaction radius', () => {
  const KINDS = ['bell']; // the golden ewe's, lamb's, black sheep's and yearling's are started by Take This (below)
  /** duel(), but the sheep in front of the dog is `kind`, not standing, and the dog is `gap` px from it. */
  function meet(kind: string, gap: number) {
    const m = duel();
    m.sim.standoff = null; m.sim.interaction = null; m.sim.standoffCool = 0;
    Object.assign(m.ram, { kind, stand: false, defy: false });
    Object.assign(m.sim.dog, { pos: { x: 600 - gap, y: 400 }, vel: { x: 0, y: 0 } });
    return { sim: m.sim, sheep: m.ram, p: m.sim.p as { interactionRadius: number; interactionHold: number; standoffGap: number } };
  }

  it('a bellwether inside it triggers an interaction: rooted, the dog holds, no bar, and it ends after the hold', () => {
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
    const { sim, sheep, p } = meet('bell', 38);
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
    expect(sim.interaction).toMatchObject({ i: 0, kind: 'bell' });
  });

  it('a golden ewe, lamb, black sheep or yearling inside the radius triggers nothing by herself', () => {
    for (const kind of ['golden', 'lamb', 'black', 'yearling']) {
      const { sim, sheep } = meet(kind, 20);
      run(sim, 1);
      expect(sim.interaction).toBeNull();
      expect(sheep.stand).toBe(false);
    }
  });

  it('take this: offered while a golden ewe is inside two thirds of his pressure radius; pressed, he closes on her and the interaction starts', () => {
    const R = meet('golden', 20).sim.takeThisRadius() as number;
    expect(R).toBeCloseTo(((meet('golden', 20).sim.p as { R_flee: number }).R_flee * 2) / 3, 6);
    expect(meet('golden', R + 10).sim.takeThisTarget()).toBe(-1); // outside the disc: no button
    expect(meet('golden', R + 10).sim.takeThis()).toBe(false);
    for (const kind of ['ewe', 'bell', 'ram']) expect(meet(kind, R - 10).sim.takeThisTarget()).toBe(-1); // only the kinds with a turn game
    for (const kind of ['lamb', 'black', 'yearling']) expect(meet(kind, R - 10).sim.takeThisTarget()).toBe(0);

    const { sim, sheep, p } = meet('golden', R - 5);
    expect(sim.takeThisTarget()).toBe(0);
    const before = sim.run.commands;
    expect(sim.takeThis()).toBe(true);
    expect(sim.run.commands).toBe(before + 1);
    expect(sim.takeThisTarget()).toBe(-1); // on his way: no button
    expect(sim.nipTarget()).toBe(-1); // she is held for him, not to be nipped
    let k = 0;
    for (; k < 600 && !sim.interaction; k++) sim.step(DT);
    expect(sim.interaction).toMatchObject({ i: 0, kind: 'golden' });
    expect(k * DT).toBeLessThan(3);
    expect(sim.dog.takeThis).toBeNull();
    expect(Math.hypot(sheep.pos.x - 600, sheep.pos.y - 400)).toBeLessThan(1); // she held where she was
    expect(Math.hypot(sim.dog.pos.x - sheep.pos.x, sim.dog.pos.y - sheep.pos.y)).toBeLessThanOrEqual(p.interactionRadius);
    expect(sim.standoff).toBeNull();
    expect(sim.goldTurn).toMatchObject({ i: 0, phase: 'ring' }); // her own game: the turn (below)
    run(sim, p.interactionHold + 0.1);
    expect(sim.interaction).not.toBeNull(); // it is not the plain hold any more
    expect(sim.dog.command).toBe('walk_on'); // his command is untouched
  });

  /** A golden ewe at (600, 400) with her herdlet (three ewes of her group) to the east, the dog to the west; Take This is pressed and the ring is live. */
  function turnGame(kind = 'golden') {
    const R = meet('golden', 20).sim.takeThisRadius() as number;
    const m = meet(kind, R - 5);
    const { sim, sheep } = m;
    for (const j of [1, 2, 3]) Object.assign(sim.sheep[j], { group: sheep.group, pos: { x: 700 + j * 8, y: 400 }, vel: { x: 0, y: 0 } });
    expect(sim.takeThis()).toBe(true);
    for (let k = 0; k < 600 && !sim.goldTurn; k++) sim.step(DT);
    expect(sim.goldTurn).not.toBeNull();
    return { sim, sheep, p: sim.p as { L: number; walkSpeed: number; vMax: number; goldTurnShow: number; goldTurnBoltDur: number; goldTurnTimeout: number } };
  }
  /** Step until the marker is on the wanted arc, a little way in from its edge. */
  function markTo(sim: any, zone: 'green' | 'red') {
    const edge = 0.15;
    for (let k = 0; k < 400; k++) {
      const a = sim.goldTurnAngle();
      if (sim.goldTurn.phase === 'ring' && [a - edge, a, a + edge].every((v) => sim.goldTurnZone(v) === zone)) return;
      sim.step(DT);
    }
    throw new Error(`the marker never reached the ${zone}`);
  }

  it('the turn: a lamb has two rings, a black sheep three, a yearling four; each hit moves the green and turns the marker, the last one takes her', () => {
    for (const [kind, cycles, points] of [['lamb', 2, 50000], ['black', 3, 100000], ['yearling', 4, 200000]] as const) {
      const { sim, sheep } = turnGame(kind);
      expect(sim.goldTurn).toMatchObject({ cycle: 0, cycles });
      const before = sim.points;
      for (let c = 1; c < cycles; c++) {
        markTo(sim, 'green');
        const { green, dir } = sim.goldTurn;
        const at = sim.goldTurnAngle();
        expect(sim.turn()).toBe(true);
        expect(sim.goldTurn, `${kind} cycle ${c}`).toMatchObject({ phase: 'ring', cycle: c });
        expect(sim.goldTurn.green).not.toBeCloseTo(green, 3); // the green has moved…
        expect(sim.goldTurnZone(sim.goldTurnAngle())).toBe('red'); // …away from the marker,
        expect(sim.goldTurnAngle()).toBeCloseTo(at, 6); // which goes on from where it was
        if (kind !== 'yearling') expect(sim.goldTurn.dir).toBe(-dir); // the other way (a yearling's: either)
        expect(sim.dog.take).toBe(-1);
        expect(sim.points).toBe(before); // only the last hit pays
      }
      markTo(sim, 'green');
      expect(sim.turn()).toBe(true);
      expect(sim.points - before).toBe(points);
      expect(sim.dog.take).toBe(0);
      expect(sim.dog.work.has(sheep)).toBe(true);
      expect(sim.interaction).toBeNull();
    }
  });

  it('the gate friends: hers is at the gate while her sheep is taken, and has a word as it is penned', () => {
    for (const [kind, who, says, reply] of [
      ['lamb', 'mary', "I'm off to school!", "I'm proud of you"],
      ['black', 'bo', 'Thank you for finding my sheep.', "It's what you pay me for"],
      ['yearling', 'red', 'You are a brave little ewe!', 'Oh, you two...'],
      ['golden', 'mod', 'This will make a lovely jumper!', 'She is a sheep, not a jumper.'],
    ] as const) {
      const { sim, sheep } = turnGame(kind);
      expect(sim.friend()).toBe(''); // not until she is taken
      const cycles = sim.goldTurn.cycles as number;
      for (let c = 0; c < cycles; c++) { markTo(sim, 'green'); sim.turn(); }
      expect(sim.dog.take).toBe(0);
      expect(sim.friend(), kind).toBe(who);
      expect(sim.talk).toEqual([]);
      sheep.through = true;
      sim.onPenned(sheep);
      expect(sim.talk).toEqual([{ who, says, reply }]);
      sim.step(DT);
      expect(sim.friend()).toBe(''); // penned: no longer taken
    }
    // a sheep penned that the dog had not taken: nobody is there to say anything
    const { sim, sheep } = turnGame('lamb');
    sim.resolveGoldTurn('bolt');
    sheep.through = true; sim.onPenned(sheep);
    expect(sim.talk).toEqual([]);
    expect(friendFor('ewe')).toBeNull();
    expect(friendFor('bell')).toBeNull();
  });

  it('the turn: a miss in any cycle and she bolts, a short bolt that dies away, and nothing is taken', () => {
    const { sim, sheep, p } = turnGame('black');
    const quick = (sim.p as { turnBoltQuick: number }).turnBoltQuick;
    markTo(sim, 'green'); sim.turn(); // one hit of three
    markTo(sim, 'red');
    const before = sim.points;
    expect(sim.turn()).toBe(true);
    expect(sim.goldTurn.phase).toBe('bolt');
    expect(sim.points).toBeLessThan(before);
    expect(sim.dog.take).toBe(-1);
    expect(sheep.boltT).toBeCloseTo(quick, 6);
    expect(sheep.turnDir.x).toBeGreaterThan(0.9); // back at her group, east of her
    run(sim, 0.4);
    const fast = Math.hypot(sheep.vel.x, sheep.vel.y);
    expect(fast).toBeGreaterThan(p.walkSpeed);
    run(sim, quick + 1.5);
    expect(sheep.boltT).toBeLessThanOrEqual(0);
    expect(Math.hypot(sheep.vel.x, sheep.vel.y)).toBeLessThan(fast * 0.6); // it has died away
  });

  it('the turn: her stress drives the marker, twice as fast when she is fully worked up', () => {
    const { sim, sheep } = turnGame();
    Object.assign(sheep, { stress: 0, stressAvg: 0 });
    expect(sim.goldTurnSpeed(sheep)).toBe(1);
    Object.assign(sheep, { stress: 0.2, stressAvg: 0.5 });
    expect(sim.goldTurnSpeed(sheep)).toBeCloseTo(1.5, 6); // the higher of now and lately
    Object.assign(sheep, { stress: 3, stressAvg: 0 });
    expect(sim.goldTurnSpeed(sheep)).toBe(2);
    sim.p.goldTurnStressSpeed = 0;
    expect(sim.goldTurnSpeed(sheep)).toBe(1);
  });

  it('the turn: 15% of the ring is green, on the side away from her herdlet, and the dog holds in the nearest corner of the shot', () => {
    const { sim, sheep, p } = turnGame();
    const gt = sim.goldTurn;
    expect(Math.cos(gt.green)).toBeLessThan(-0.99); // the herdlet is east of her: away is west
    expect(gt.r).toBeCloseTo(3.5 * p.L, 6); // about two dog lengths
    let green = 0;
    const N = 3600;
    for (let k = 0; k < N; k++) if (sim.goldTurnZone((k / N) * 2 * Math.PI) === 'green') green++;
    expect(green / N).toBeCloseTo(0.15, 2);
    expect(sim.goldTurnZone(gt.green)).toBe('green');
    expect(sim.goldTurnZone(gt.green + Math.PI)).toBe('red'); // the way to the herdlet
    // the corner: on a diagonal of the shot, on the dog's side, inside its circle
    expect(gt.corner.x).toBeLessThan(sheep.pos.x);
    expect(Math.abs(gt.corner.x - sheep.pos.x)).toBeCloseTo(Math.abs(gt.corner.y - sheep.pos.y), 6);
    expect(Math.hypot(gt.corner.x - sheep.pos.x, gt.corner.y - sheep.pos.y)).toBeGreaterThan(1.5 * p.L);
    expect(Math.hypot(gt.corner.x - sheep.pos.x, gt.corner.y - sheep.pos.y)).toBeLessThanOrEqual(gt.r + 1);
    const a0 = sim.goldTurnAngle();
    run(sim, 1);
    expect(sim.goldTurnAngle()).not.toBeCloseTo(a0, 3); // the marker goes round
    expect(Math.hypot(sim.dog.pos.x - gt.corner.x, sim.dog.pos.y - gt.corner.y)).toBeLessThan(1); // he is there, and holds
    expect(Math.hypot(sheep.pos.x - 600, sheep.pos.y - 400)).toBeLessThan(1); // she is rooted
    expect(sim.nipTarget()).toBe(-1);
    expect(sim.takeThisTarget()).toBe(-1);
    expect(sim.heelNip()).toBe(false); // the nip is not this game's press
    expect(sim.goldTurn.phase).toBe('ring');
  });

  it('the turn, on the green: the game ends on the spot, and the dog circles round between her and the rest and eases her away from them', () => {
    const { sim, sheep } = turnGame(); // her herdlet is east of her, the dog came in from the west
    markTo(sim, 'green');
    const before = sim.run.commands, score0 = sim.points;
    expect(sim.turn()).toBe(true);
    expect(sim.run.commands).toBe(before + 1); // the turn is the player's; the dog's flank that follows is his own
    expect(sim.turn()).toBe(false); // one press a game
    expect(sim.scoreEvents[sim.scoreEvents.length - 1]).toMatchObject({ kind: 'standoff', label: 'TAKE THIS +10000', zone: 'nip' });
    expect(sim.points).toBe(score0 + 10000);
    expect(sim.goldTurn).toBeNull(); // over at once: the camera is free to go home
    expect(sim.interaction).toBeNull();
    expect(sim.dog.take).toBe(0);
    expect(['come_by', 'away']).toContain(sim.dog.command); // he flanks round her
    expect(sim.dog.splitAim).toBe(true);
    expect(sim.takeThisTarget()).toBe(-1);
    for (const j of [1, 2, 3]) sim.sheep[j].pos = { x: 700 + j * 8, y: 400 }; // (the others parked where they were)
    let eased = false;
    for (let k = 0; k < 60 * 12 && !eased; k++) {
      sim.step(DT);
      for (const j of [1, 2, 3]) { sim.sheep[j].pos = { x: 700 + j * 8, y: 400 }; sim.sheep[j].vel = { x: 0, y: 0 }; }
      eased = sim.dog.command === 'easy';
    }
    expect(eased).toBe(true); // …and eases into a slow drive by himself
    expect(sim.dog.take).toBe(0); // she stayed inside his pressure radius the whole way round
    expect(sim.dog.pos.x).toBeGreaterThan(sheep.pos.x); // on the side the rest are on
    const x0 = sheep.pos.x;
    for (let k = 0; k < 60 * 3; k++) {
      sim.step(DT);
      for (const j of [1, 2, 3]) { sim.sheep[j].pos = { x: 700 + j * 8, y: 400 }; sim.sheep[j].vel = { x: 0, y: 0 }; }
    }
    expect(sheep.pos.x).toBeLessThan(x0 - 5); // she walks away from him, and from them
    expect(sim.dog.take).toBe(0);
    expect(sim.run.commands).toBe(before + 1);
    sim.setCommand('lie_down'); // the player's next command: the drive line is the pen's again
    expect(sim.dog.splitAim).toBe(false);
    expect(sim.dog.take).toBe(0);
  });

  it('take this: after a turn on the green every command works her alone, until leave it', () => {
    const { sim, sheep, p } = turnGame();
    markTo(sim, 'green');
    sim.turn();
    expect(sim.dog.take).toBe(0);
    expect([...sim.dog.work]).toEqual([sheep]);
    run(sim, p.goldTurnShow + 0.1);
    expect(sim.goldTurn).toBeNull();
    expect(Math.hypot(sim.gcm.x - sheep.pos.x, sim.gcm.y - sheep.pos.y)).toBeLessThan(2); // his flock is her (the centre is a tick behind her walk)
    expect(sim.takeThisTarget()).toBe(-1); // no Take This while he has one
    run(sim, 6); // she is near nobody, and still his; near the others would not end it either
    Object.assign(sim.sheep[5], { pos: { x: sheep.pos.x + 10, y: sheep.pos.y } });
    run(sim, 0.5);
    expect(sim.dog.take).toBe(0);
    sim.setCommand('come_by'); // a flank goes round her, not the flock
    run(sim, 3);
    expect(Math.hypot(sim.dog.pos.x - sheep.pos.x, sim.dog.pos.y - sheep.pos.y)).toBeLessThan(200);
    expect(sim.dog.take).toBe(0); // commands do not end it

    const before = sim.run.commands;
    expect(sim.leaveIt()).toBe(true);
    expect(sim.run.commands).toBe(before + 1);
    expect(sim.dog.take).toBe(-1);
    expect(sim.dog.work).toBeNull();
    const whole = sim.computeGCM(true);
    expect(Math.hypot(sim.gcm.x - whole.x, sim.gcm.y - whole.y)).toBeLessThan(1e-6); // the whole flock again
    expect(sim.leaveIt()).toBe(false);
  });

  it('take this: she does not try to rejoin the others, and gives way to the dog where an untaken ewe would hold', () => {
    // the same ewe, 60 px from a group of three, the dog lying 90 px off on her other side: taken or not
    const settle = (taken: boolean) => {
      const { sim, sheep } = turnGame();
      markTo(sim, 'green');
      sim.turn();
      run(sim, 3); // the game is over and her walk away is done
      expect(sim.dog.take).toBe(0);
      if (!taken) sim.leaveIt();
      sim.setCommand('lie_down');
      Object.assign(sheep, { pos: { x: 600, y: 400 }, vel: { x: 0, y: 0 }, idle: false, boldness: 0.9 });
      for (const j of [1, 2, 3]) Object.assign(sim.sheep[j], { pos: { x: 660 + j * 6, y: 400 }, vel: { x: 0, y: 0 } });
      Object.assign(sim.dog, { pos: { x: 510, y: 400 }, vel: { x: 0, y: 0 } });
      return { sim, sheep };
    };
    // the dog far away (the radius check switched off, since out there the take would drop): only the flock could move her
    const drift = (taken: boolean) => {
      const { sim, sheep } = settle(taken);
      sim.pruneWork = () => {};
      for (let k = 0; k < 360; k++) {
        sim.dog.pos = { x: 200, y: 700 }; sim.dog.vel = { x: 0, y: 0 };
        sim.step(DT);
      }
      return Math.hypot(sheep.pos.x - 600, sheep.pos.y - 400); // how far she has gone
    };
    expect(drift(false)).toBeGreaterThan(30); // an untaken ewe goes after her group
    expect(drift(true)).toBeLessThan(10); // the taken one stays where the dog left her

    // a bold ewe holds her ground against light pressure; taken, she gives way at once
    const hold = settle(false), give = settle(true);
    for (const m of [hold, give]) { // the dog on an easy 100 px west of her, his eye on her: felt, but only lightly
      m.sim.setCommand('easy');
      Object.assign(m.sim.dog, { pos: { x: 500, y: 400 }, vel: { x: 0, y: 0 }, facing: 0 });
      m.sheep.boldness = 1;
    }
    const fHold = hold.sim.flee(0, DT), fGive = give.sim.flee(0, DT);
    expect(give.sheep.stress).toBeGreaterThan(0);
    expect(Math.hypot(fHold.x, fHold.y)).toBe(0);
    expect(fGive.x).toBeGreaterThan(0); // straight away from him
  });

  it('take this: outside his pressure radius the take is off, and she must be taken again with take this', () => {
    const { sim, sheep, p } = turnGame();
    const R = (sim.p as { R_flee: number }).R_flee;
    markTo(sim, 'green');
    sim.turn();
    run(sim, p.goldTurnShow + 0.1);
    sim.setCommand('lie_down');
    Object.assign(sim.dog, { pos: { x: sheep.pos.x - (R - 10), y: sheep.pos.y }, vel: { x: 0, y: 0 } });
    sim.step(DT);
    expect(sim.dog.take).toBe(0); // inside it: still his
    Object.assign(sim.dog, { pos: { x: sheep.pos.x - (R + 15), y: sheep.pos.y }, vel: { x: 0, y: 0 } });
    sim.step(DT);
    expect(sim.dog.take).toBe(-1);
    expect(sim.dog.work).toBeNull();
    expect(sim.dog.takeLost).toBe(1);
    expect(sim.leaveIt()).toBe(false); // nothing to leave
    // …and Take This is offered on her again once he is back in reach
    run(sim, 3);
    Object.assign(sim.dog, { pos: { x: sheep.pos.x - 40, y: sheep.pos.y }, vel: { x: 0, y: 0 } });
    expect(sim.takeThisTarget()).toBe(0);
  });

  it('take this ends by itself when she is penned, and a bolt takes nothing', () => {
    const a = turnGame();
    markTo(a.sim, 'green');
    a.sim.turn();
    a.sheep.through = true;
    run(a.sim, 0.1);
    expect(a.sim.dog.take).toBe(-1);
    expect(a.sim.dog.work).toBeNull();

    const b = turnGame();
    markTo(b.sim, 'red');
    b.sim.turn();
    expect(b.sim.dog.take).toBe(-1);
    expect(b.sim.dog.work).toBeNull();
  });

  it('the turn, on the red: she bolts at her herdlet and on through it, flat out', () => {
    const { sim, sheep, p } = turnGame();
    markTo(sim, 'red');
    const score0 = sim.points;
    expect(sim.turn()).toBe(true);
    expect(sim.goldTurn.phase).toBe('bolt');
    expect(sim.scoreEvents[sim.scoreEvents.length - 1]).toMatchObject({ kind: 'standoff', label: 'BOLTS −50000', zone: 'stomp' });
    expect(sim.points).toBe(score0 - 50000);
    let top = 0;
    for (let k = 0; k < Math.round(p.goldTurnBoltDur / DT); k++) { sim.step(DT); top = Math.max(top, Math.hypot(sheep.vel.x, sheep.vel.y)); }
    expect(top).toBeGreaterThan(Math.min(p.walkSpeed, p.vMax) + 5); // faster than any walk
    expect(sheep.pos.x).toBeGreaterThan(724); // past where the herdlet stood
    expect(sim.goldTurn).toBeNull();
  });

  it('the turn: no press is a bolt', () => {
    const { sim, sheep, p } = turnGame();
    run(sim, p.goldTurnTimeout + 0.1);
    expect(sim.goldTurn.phase).toBe('bolt');
    expect(sheep.boltT).toBeGreaterThan(0);
  });

  it('the turn is seen from over the top of her: the shot\'s radius of ground fits the smaller side of any screen', () => {
    for (const aspect of [0.5, 1, 2.2]) {
      const pose = topShotPose({ top: { x: 600, y: 400 }, r: 24 }, 50, aspect);
      expect(pose.target).toEqual([600, 0, 400]);
      const [x, y, z] = pose.pos;
      expect(x).toBe(600);
      expect(z).toBeGreaterThan(400); // a little from the south: north stays up
      expect(Math.atan2(z - 400, y)).toBeLessThan((6 * Math.PI) / 180); // all but straight down
      const half = Math.hypot(y, z - 400) * Math.tan((25 * Math.PI) / 180) * Math.min(1, aspect);
      expect(half).toBeGreaterThanOrEqual(24);
      expect(half).toBeLessThan(24 * 1.2);
    }
  });

  it('take this: any command calls it off and lets her go', () => {
    const { sim, sheep } = meet('golden', 55);
    expect(sim.takeThis()).toBe(true);
    run(sim, 0.2);
    expect(sheep.stand).toBe(true);
    sim.setCommand('lie_down');
    expect(sim.dog.takeThis).toBeNull();
    expect(sheep.stand).toBe(false);
    run(sim, 2);
    expect(sim.interaction).toBeNull();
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
      const s = new Session('standoff', 7); // a seed the demo pens all twenty at on the half-size field (owner 2026-11-21): 38 games. At seed 42 it pens 8 in four minutes, at 6 fifteen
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
    expect(a.games).toBeGreaterThan(10); // 16 at this seed since a ram nipped twice gives up (ramNipsDone, owner 2026-11-21): twenty rams are forty games at most. Before that, in four minutes: 53 at this seed (67, 71 and 58 at seeds 42, 7 and 99) with the ram's own start rule, inside half the pressure radius; 50 (14, 12, 39) while it waited for the 40 px interaction radius
    expect(a.games).toBeLessThanOrEqual(40); // (not a rule of the sim: a nip the demo calls off with its next command does not count, and the ram stands again. Seed 6 has 80 games that way)
    expect(a.penned).toBeGreaterThan(0);
    expect(play()).toEqual(a);
  }, 120_000);
});

describe('the one-kind games', () => {
  it('every special kind has a mode whose flock of twenty is all that kind (lambs: ten ewes, a lamb beside each; black sheep and yearlings: five among twenty-five ewes), the same for a seed', () => {
    expect(Object.values(MODE_KIND).sort()).toEqual(['bell', 'black', 'lamb', 'ram', 'yearling']);
    for (const [mode, kind] of Object.entries(MODE_KIND) as [Mode, string][]) {
      expect(parseMode(mode)).toBe(mode);
      expect(MODE_INFO[mode].main).toBeFalsy();
      const sheep = new Session(mode, 42).sim.sheep as { kind: string; mother: number; pos: { x: number; y: number } }[];
      const mixed = KIND_MIXED[mode];
      expect(sheep.length).toBe(mixed ? mixed.flock : 20);
      if (mixed) { // black sheep and yearlings: a few among ordinary ewes
        expect(sheep.filter((q) => q.kind === kind).length).toBe(mixed.few);
        expect(sheep.filter((q) => q.kind === 'ewe').length).toBe(mixed.flock - mixed.few);
      }
      if (kind === 'lamb') {
        expect(sheep.filter((q) => q.kind === 'lamb').length).toBe(10);
        for (const q of sheep.filter((x) => x.kind === 'lamb')) {
          const mum = sheep[q.mother]!;
          expect(mum.kind).toBe('ewe');
          expect(Math.hypot(q.pos.x - mum.pos.x, q.pos.y - mum.pos.y)).toBeLessThan(40);
        }
      } else if (!mixed) expect(sheep.every((q) => q.kind === kind)).toBe(true);
      const again = new Session(mode, 42).sim.sheep as typeof sheep;
      expect(again.map((q) => `${q.kind}@${q.pos.x.toFixed(2)}`)).toEqual(sheep.map((q) => `${q.kind}@${q.pos.x.toFixed(2)}`));
      const s = new Session(mode, 42);
      s.setDemo(true);
      s.runTicks(600); // plays without a throw
      expect(s.tick).toBe(600);
    }
  });

  it('only the pasture has side objectives', () => {
    for (const mode of MODES) expect(new Session(mode, 42).sim.sideObjectives.length > 0, mode).toBe(mode === 'pasture');
  });

  it('the target games: over when every sheep of the kind is penned, and any other sheep penned costs 10000', () => {
    expect(MODE_TARGET).toEqual({ golden: 'golden', lamb: 'lamb', black: 'black', yearling: 'yearling' });
    for (const [mode, kind] of Object.entries(MODE_TARGET) as [Mode, string][]) {
      const sim = new Session(mode, 42).sim;
      sim.step(DT);
      const sheep = sim.sheep as { kind: string; through: boolean }[];
      const other = sheep.find((q) => q.kind !== kind)!;
      const before = sim.points as number;
      other.through = true;
      sim.onPenned(other);
      expect(sim.tally.stray, mode).toBe(-10000);
      expect(sim.points).toBeLessThan(before - 9000); // it still pays its own crossing
      const targets = sheep.filter((q) => q.kind === kind);
      for (const q of targets.slice(1)) { q.through = true; sim.onPenned(q); }
      expect(sim.tally.stray).toBe(-10000); // the wanted ones cost nothing
      sim.step(DT);
      expect(sim.run.finished, mode).toBe(false); // one still out
      targets[0]!.through = true;
      sim.onPenned(targets[0]);
      sim.step(DT);
      expect(sim.run).toMatchObject({ finished: true, won: true });
      expect(sheep.some((q) => !q.through)).toBe(true); // the rest are still on the field
    }
    const plain = new Session('pasture', 42).sim;
    const q = plain.sheep[0];
    q.through = true; plain.onPenned(q);
    expect(plain.tally.stray).toBeUndefined();
  });

  it('a ram nipped once is half as bold; nipped twice he does not stand the dog off again', () => {
    const { sim, ram } = duel();
    sim.standoff = null; sim.interaction = null; sim.standoffCool = 0;
    const bold = ram.boldness as number;
    const advance = () => { // the dog coming on at him from 38 px: does he stand?
      Object.assign(ram, { stand: false, standCool: 0, offV: 0, offKind: '' });
      Object.assign(sim.dog, { pos: { x: 562, y: 400 }, vel: { x: 60, y: 0 } });
      sim.flee(0, DT);
      return ram.stand as boolean;
    };
    expect(advance()).toBe(true);
    sim.driveOff(ram, 'slow'); // a feint is not a nip
    expect(ram.nips).toBe(0);
    ram.boldness = bold;
    sim.driveOff(ram, 'fast'); // nipped once
    expect(ram.nips).toBe(1);
    expect(ram.boldness).toBeCloseTo(bold / 2);
    expect(advance()).toBe(true); // he will still try
    sim.driveOff(ram, 'bolt'); // twice
    expect(ram.nips).toBe(2);
    expect(advance()).toBe(false); // …and no more
  });

  it('take these: a flocklet inside his take this radius becomes his flock, until leave these', () => {
    const sim = new Session('golden', 42).sim;
    sim.step(DT);
    type S = { pos: { x: number; y: number }; group: number; kind: string };
    const sheep = sim.sheep as S[];
    const by = [0, 1, 2].map((g) => sheep.filter((q) => q.group === g));
    const centre = (qs: S[]) => ({ x: qs.reduce((a, q) => a + q.pos.x, 0) / qs.length, y: qs.reduce((a, q) => a + q.pos.y, 0) / qs.length });
    const R = sim.takeThisRadius() as number; // the same radius the special sheep use
    const beside = (qs: S[], gap: number) => { // the dog `gap` px from the nearest sheep of the group, on the side away from its centre
      const c = centre(qs);
      const far = qs.reduce((a, q) => (Math.hypot(q.pos.x - c.x, q.pos.y - c.y) > Math.hypot(a.pos.x - c.x, a.pos.y - c.y) ? q : a));
      const dx = far.pos.x - c.x, dy = far.pos.y - c.y, dd = Math.hypot(dx, dy) || 1;
      Object.assign(sim.dog, { pos: { x: far.pos.x + (dx / dd) * gap, y: far.pos.y + (dy / dd) * gap }, vel: { x: 0, y: 0 } });
    };
    const [large, , small] = by as [S[], S[], S[]];
    beside(large, 20);
    expect(sim.takeTheseTarget()).toBeNull(); // the largest group is the main flock, not a flocklet
    beside(small, R + 15);
    expect(sim.takeTheseTarget()).toBeNull(); // not near enough
    expect(sim.takeThese()).toBe(false);
    beside(small, R - 10);
    expect(sim.takeTheseTarget()).toBeNull(); // six sheep: under takeTheseMin (7) it is not a group to take
    sim.p.takeTheseMin = 1;
    const t = sim.takeTheseTarget() as number[];
    expect(t.map((i) => sheep[i]).sort()).toEqual([...small].sort());

    const whole = sim.computeGCM(true);
    const before = sim.run.commands;
    expect(sim.takeThese()).toBe(true);
    expect(sim.run.commands).toBe(before + 1);
    expect(sim.dog.these).toBe(true);
    expect(sim.takeTheseTarget()).toBeNull(); // he has one
    const c = centre(small);
    expect(Math.hypot(sim.gcm.x - c.x, sim.gcm.y - c.y)).toBeLessThan(1e-6); // his flock is the flocklet
    expect(sim.hull.length).toBeGreaterThan(0);
    expect(sim.hull.every((h: { x: number; y: number }) => small.some((q) => q.pos === h || (q.pos.x === h.x && q.pos.y === h.y)))).toBe(true); // the outline goes round it alone
    // it and the others ignore each other, and its sheep give way to him directly
    const i = sheep.indexOf(small[0]!);
    const side = sim.ownSide(i, sim.neighborsOf(i)) as { j: number }[];
    expect(side.length).toBe(small.length - 1);
    expect(side.every((n) => small.includes(sheep[n.j]!))).toBe(true);
    const j = sheep.indexOf(large[0]!);
    expect((sim.ownSide(j, sim.neighborsOf(j)) as { j: number }[]).some((n) => small.includes(sheep[n.j]!))).toBe(false);
    // take this is still offered on its golden ewe
    const gold = small.find((q) => q.kind === 'golden')!;
    Object.assign(sim.dog, { pos: { x: gold.pos.x - 30, y: gold.pos.y }, vel: { x: 0, y: 0 } });
    expect(sim.takeThisTarget()).toBe(sheep.indexOf(gold));
    run(sim, 5); // it does not end by itself
    expect(sim.dog.these).toBe(true);

    expect(sim.leaveThese()).toBe(true);
    expect(sim.dog.these).toBe(false);
    expect(sim.dog.work).toBeNull();
    const now = sim.computeGCM(true);
    expect(Math.hypot(sim.gcm.x - now.x, sim.gcm.y - now.y)).toBeLessThan(1e-6);
    expect(Math.hypot(now.x - whole.x, now.y - whole.y)).toBeLessThan(120); // (the whole flock again; it has moved a little meanwhile)
    expect(sim.leaveThese()).toBe(false);
  });

  it('take these and take those: two flocklets in reach are both offered, nearer first, and take this is not', () => {
    const sim = new Session('golden', 42).sim;
    sim.step(DT);
    type S = { pos: { x: number; y: number }; vel: { x: number; y: number }; group: number; kind: string };
    const sheep = sim.sheep as S[];
    const [large, medium, small] = [0, 1, 2].map((g) => sheep.filter((q) => q.group === g)) as [S[], S[], S[]];
    // the small group in a tight knot at (300, 300), the medium one at (420, 300), the dog between them nearer the small; the large far off
    small.forEach((q, k) => { q.pos = { x: 290 + (k % 3) * 8, y: 292 + Math.floor(k / 3) * 8 }; q.vel = { x: 0, y: 0 }; });
    medium.forEach((q, k) => { q.pos = { x: 420 + (k % 4) * 8, y: 290 + Math.floor(k / 4) * 8 }; q.vel = { x: 0, y: 0 }; });
    large.forEach((q, k) => { q.pos = { x: 700 + (k % 6) * 8, y: 600 + Math.floor(k / 6) * 8 }; q.vel = { x: 0, y: 0 }; });
    Object.assign(sim.dog, { pos: { x: 350, y: 300 }, vel: { x: 0, y: 0 } });
    expect((sim.takeTheseTargets() as number[][]).length).toBe(1); // the small group (six) is under takeTheseMin: only the medium one is on offer
    sim.p.takeTheseMin = 1;
    const t = sim.takeTheseTargets() as number[][];
    expect(t.length).toBe(2);
    expect(t[0]!.map((i) => sheep[i]).sort()).toEqual([...small].sort()); // these: the nearer
    expect(t[1]!.map((i) => sheep[i]).sort()).toEqual([...medium].sort()); // those
    // golden ewes are in reach, but with two flocklets on offer there is no take this
    const gold = small.find((q) => q.kind === 'golden')!;
    expect(Math.hypot(gold.pos.x - 350, gold.pos.y - 300)).toBeLessThan(sim.takeThisRadius());
    expect(sim.takeThisTarget()).toBe(-1);
    expect(sim.takeThis()).toBe(false);
    // the main flock moved into reach as well changes nothing: it is not a flocklet, and there are never more than two
    expect(sim.takeThese(1)).toBe(true); // take those
    expect([...sim.dog.work].sort()).toEqual([...medium].sort());
    expect(sim.dog.these).toBe(true);
    expect(sim.takeTheseTargets()).toEqual([]);
    // the flocklet is his: now take this is offered on a golden ewe in reach
    const g2 = medium.find((q) => q.kind === 'golden')!;
    Object.assign(sim.dog, { pos: { x: g2.pos.x + 30, y: g2.pos.y + 40 }, vel: { x: 0, y: 0 } });
    expect(sim.takeThisTarget()).toBeGreaterThanOrEqual(0);
  });

  it('gold rush: three groups, one large, one medium, one small, each with one golden ewe, the same for a seed', () => {
    expect(parseMode('golden')).toBe('golden');
    expect(modeParams('golden', 7)).toMatchObject({ sheepCount: 42, goldenPerGroup: 1, driveGateMax: 0 });
    type Q = { kind: string; group: number; wanderer: boolean; pos: { x: number; y: number } };
    for (const seed of [1, 2, 3, 7, 42, 99]) {
      const sheep = new Session('golden', seed).sim.sheep as Q[];
      const groups = [...new Set(sheep.map((q) => q.group))].map((g) => sheep.filter((q) => q.group === g));
      expect(groups.map((g) => g.length), `seed ${seed}`).toEqual([...GOLD_RUSH_GROUPS]);
      const mid = (g: Q[]) => ({ x: g.reduce((a, q) => a + q.pos.x, 0) / g.length, y: g.reduce((a, q) => a + q.pos.y, 0) / g.length });
      const mids = groups.map(mid);
      groups.forEach((g, k) => {
        expect(g.filter((q) => q.kind === 'golden').length, `seed ${seed} group ${k}`).toBe(1);
        expect(g.every((q) => q.kind === 'golden' || q.kind === 'ewe')).toBe(true);
        expect(g.every((q) => !q.wanderer)).toBe(true);
        // the three stand apart: every sheep is nearer its own group's middle than any other's
        for (const q of g) for (let j = 0; j < 3; j++) if (j !== k) expect(Math.hypot(q.pos.x - mids[k]!.x, q.pos.y - mids[k]!.y), `seed ${seed}`).toBeLessThan(Math.hypot(q.pos.x - mids[j]!.x, q.pos.y - mids[j]!.y));
      });
      const again = new Session('golden', seed).sim.sheep as Q[];
      expect(again.map((q) => `${q.kind}@${q.pos.x.toFixed(2)}`)).toEqual(sheep.map((q) => `${q.kind}@${q.pos.x.toFixed(2)}`));
    }
    const s = new Session('golden', 42);
    s.setDemo(true);
    s.runTicks(600); // plays without a throw
    expect(s.tick).toBe(600);
    // the ordinary pasture is untouched: no fixed groups, no golden ewe per group
    expect(modeParams('pasture', 7)).toMatchObject({ spawnGroupLarge: 0, spawnGroupMedium: 0, spawnGroupSmall: 0, goldenPerGroup: 0 });
  });

  it('the start menu has one top game, Pasture (owner 2026-11-30)', () => {
    expect(MODES.filter((m) => MODE_INFO[m].main)).toEqual(['pasture']);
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
