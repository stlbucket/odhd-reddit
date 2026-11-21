// Bark, Shove and Lean (owner 2026-11-19, docs/decisions.md "What Bark, Shove and Lean do"):
// three dog verbs of their own. Seeded, controlled setups in the style of sim.test.ts.
import { describe, expect, it } from 'vitest';
import { buildParams, FlockSim, SETTINGS } from './index';

const DT = 1 / 60;
type V = { x: number; y: number };
const dist = (a: V, b: V) => Math.hypot(a.x - b.x, a.y - b.y);

// mkc() of sim.test.ts: a course from the schema params, no specials / gates / obstacles unless asked.
function mkc(over: Record<string, unknown> = {}): FlockSim {
  const p = buildParams(SETTINGS);
  Object.assign(p, { obstacleRandom: false, obstacleFreq: 0, driveGateMax: 0, specials: false, sideObjectiveCount: 0, bullMax: 0 }, over);
  return new FlockSim(p);
}
const steps = (sim: FlockSim, secs: number, each?: () => void) => {
  for (let i = 0; i < Math.round(secs / DT); i++) {
    sim.step(DT);
    each?.();
  }
};
const meanStress = (sim: FlockSim) => {
  const act = sim.sheep.filter((s: { through: boolean; down: boolean }) => !s.through && !s.down);
  return act.reduce((n: number, s: { stress: number }) => n + s.stress, 0) / Math.max(1, act.length);
};
/** The nearest live sheep in the dog's front (toward the flock centre): what the drive governor reads. */
function nearestAhead(sim: FlockSim): number {
  const d = sim.dog, g = sim.computeGCM();
  const f = Math.atan2(g.y - d.pos.y, g.x - d.pos.x), fx = Math.cos(f), fy = Math.sin(f);
  let best = Infinity;
  for (const s of sim.sheep) {
    if (s.down || s.through) continue;
    const dx = s.pos.x - d.pos.x, dy = s.pos.y - d.pos.y, dd = Math.hypot(dx, dy);
    if (dd > 1e-6 && (dx * fx + dy * fy) / dd < 0.3) continue;
    best = Math.min(best, dd);
  }
  return best;
}
function kindSim(kind: string, over: Record<string, unknown> = {}): FlockSim {
  for (let seed = 1; seed < 600; seed++) {
    const s = mkc({ seed, sheepCount: 12, specials: true, ...over });
    if (s.sheep.some((q: { kind: string }) => q.kind === kind)) return s;
  }
  throw new Error(`no ${kind} in 600 seeds`);
}
/** The same start every time: the flock packed at the field's centre, the dog `back` px behind it (away from the pen). */
function herd(s: FlockSim, back: number) {
  const r = s.playRect(), c = { x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 };
  s.sheep.forEach((q: { pos: V; vel: V }, j: number) => {
    q.pos = { x: c.x + ((j % 5) - 2) * 20, y: c.y + (Math.floor(j / 5) - 1.5) * 20 };
    q.vel = { x: 0, y: 0 };
  });
  const goal = s.aim(), ax = c.x - goal.x, ay = c.y - goal.y, al = Math.hypot(ax, ay);
  Object.assign(s.dog, { pos: { x: c.x + (ax / al) * back, y: c.y + (ay / al) * back }, vel: { x: 0, y: 0 } });
  s.gcm = s.computeGCM();
  s.faceFlock();
}
/** Park every sheep but `keep` far away in a corner, the dog at (500, 400) facing +x on `cmd`. */
function stage(s: FlockSim, keep: number[], cmd: string) {
  s.sheep.forEach((q: { pos: V; vel: V }, j: number) => {
    if (!keep.includes(j)) q.pos = { x: 100 + j * 3, y: 100 };
    q.vel = { x: 0, y: 0 };
  });
  Object.assign(s.dog, { pos: { x: 500, y: 400 }, vel: { x: 0, y: 0 }, facing: 0, command: cmd, intensity: 1, impulse: null, nip: null, bark: null, shove: null });
}

describe('Bark', () => {
  it('spikes the threat on every sheep inside barkRadius, eye cone or not, and none beyond; the dog keeps his command', () => {
    const s = mkc({ seed: 42, sheepCount: 12 });
    s.step(DT);
    const p = s.p;
    expect(p.barkRadius).toBeGreaterThan(p.R_flee);
    stage(s, [0, 1, 2], 'walk_on');
    s.sheep[0].pos = { x: 500 - 200, y: 400 }; // behind him (out of the eye cone) and outside R_flee, inside the bark
    s.sheep[1].pos = { x: 500, y: 400 + p.barkRadius - 20 }; // square to his eye, at the edge of the bark
    s.sheep[2].pos = { x: 500 - p.barkRadius - 40, y: 400 }; // beyond the bark
    const feel = () => [0, 1, 2].map((i) => (s.flee(i, DT), s.sheep[i].stress as number));
    const before = feel();
    const cmds = s.run.commands;
    s.setCommand('bark');
    const during = feel();
    expect(before).toEqual([0, 0, 0]);
    expect(during[0]).toBeGreaterThan(0.5);
    expect(during[1]).toBeGreaterThan(0.5);
    expect(during[2]).toBe(0);
    expect(s.dog.command).toBe('walk_on');
    expect(s.run.commands).toBe(cmds + 1);
    // a sheep already pressed by the eye tips over the panic threshold
    s.sheep[1].pos = { x: 500 + 60, y: 400 };
    s.flee(1, DT);
    expect(s.sheep[1].panic).toBe(true);
    // the burst lasts about a second, then he is plain walk-on again
    for (let k = 0; k < Math.round((p.barkBurst + 0.1) / DT); k++) s.stepDog(DT);
    expect(s.dog.bark).toBeNull();
    expect(s.dog.command).toBe('walk_on');
    Object.assign(s.dog, { pos: { x: 500, y: 400 }, facing: 0 });
    s.sheep[0].pos = { x: 500 - 200, y: 400 };
    s.flee(0, DT);
    expect(s.sheep[0].stress).toBe(0);
  });

  it('breaks a standing ram from where the dog stands — no dive, even out past heel-nip reach', () => {
    // with the defaults a stand never outlives ramStandRelease (110 px < heelNipReach 150 px), so a bark
    // first breaks one at the edge of the stand with the dog standing still…
    const s = kindSim('ram');
    s.step(DT);
    const ri = s.sheep.findIndex((q: { kind: string }) => q.kind === 'ram'), ram = s.sheep[ri];
    stage(s, [ri], 'easy');
    const standAt = (dx: number) => {
      ram.pos = { x: 500 + dx, y: 400 };
      Object.assign(ram, { stand: true, standLie: 0, standFace: 0, standCool: 0, yieldT: 0, nipT: 0, protest: 0 });
    };
    standAt(s.p.ramStandRelease - 5);
    s.flee(ri, DT);
    expect(ram.stand).toBe(true); // a held easy does not move him
    s.setCommand('bark');
    s.flee(ri, DT);
    expect(ram.stand).toBe(false);
    expect(ram.yieldT).toBeGreaterThan(0); // he trots off, away from the dog
    const x0 = ram.pos.x;
    for (let k = 0; k < 120; k++) s.integrate(ri, DT);
    expect(ram.pos.x - x0).toBeGreaterThan(30);
    expect(s.dog.command).toBe('easy');
    expect(s.dog.nip).toBeNull();
    // …and a ram that holds his stand further out (ramStandRelease raised) is broken at 200 px, where no nip reaches
    const t = kindSim('ram', { ramStandRelease: 400 });
    t.step(DT);
    const rj = t.sheep.findIndex((q: { kind: string }) => q.kind === 'ram'), r2 = t.sheep[rj];
    stage(t, [rj], 'easy');
    r2.pos = { x: 500 + 200, y: 400 };
    Object.assign(r2, { stand: true, standLie: 0, standFace: 0, standCool: 0, yieldT: 0, nipT: 0, protest: 0 });
    expect(200).toBeGreaterThan(t.p.heelNipReach);
    t.flee(rj, DT);
    expect(r2.stand).toBe(true);
    expect(t.nipTarget()).toBe(-1); // out of heel-nip reach
    t.setCommand('bark');
    t.flee(rj, DT);
    expect(r2.stand).toBe(false);
    expect(t.dog.command).toBe('easy');
  });
});

describe('Shove', () => {
  it('closes in past the drive trail gap for about 2 s, then drops back to the last command', () => {
    const run = (shove: boolean, prior: string) => {
      const s = mkc({ seed: 1337, sheepCount: 20 });
      s.step(DT);
      herd(s, 200);
      s.setCommand('walk_on');
      steps(s, 6); // the dog is trailing the flock at his gap
      if (prior !== 'walk_on') s.setCommand(prior);
      const cmd0 = s.dog.command;
      const n0 = s.run.commands;
      if (shove) s.setCommand('shove');
      let closest = Infinity;
      steps(s, s.p.shoveTime - 0.1, () => (closest = Math.min(closest, nearestAhead(s))));
      const live = !!s.dog.shove;
      steps(s, 0.3);
      return { closest, live, after: s.dog.shove, cmd0, cmd: s.dog.command, counted: s.run.commands - n0, stress: s.run.stress };
    };
    const plain = run(false, 'walk_on'), shoved = run(true, 'walk_on');
    const gap = (buildParams(SETTINGS) as { driveTrailGap: number }).driveTrailGap;
    expect(plain.closest).toBeGreaterThan(gap * 0.75); // walk-on respects his gap
    expect(shoved.closest).toBeLessThan(gap * 0.75); // the shove goes straight in
    expect(shoved.closest).toBeLessThan(plain.closest - 10);
    expect(shoved.stress).toBeGreaterThan(plain.stress); // …at a cost
    expect(shoved.live).toBe(true);
    expect(shoved.after).toBeNull();
    expect(shoved.cmd).toBe('walk_on'); // the stall watch does not hand a shoved walk-on off to easy
    expect(shoved.counted).toBe(1);
    // from a lie-down: he gets up, shoves, and lies back down
    const down = run(true, 'lie_down');
    expect(down.cmd0).toBe('lie_down');
    expect(down.closest).toBeLessThan(gap * 0.75);
    expect(down.cmd).toBe('lie_down');
    expect(down.after).toBeNull();
  });

  it('is called off by a new command', () => {
    const s = mkc({ seed: 3, sheepCount: 10 });
    s.setCommand('walk_on');
    steps(s, 3);
    s.setCommand('shove');
    steps(s, 0.5);
    s.setCommand('lie_down');
    expect(s.dog.shove).toBeNull();
    expect(s.dog.command).toBe('lie_down');
  });
});

describe('Stand (was Lean)', () => {
  it('holds his spot while the sheep in front ease away, at less stress than walk on', () => {
    const run = (cmd: string) => {
      const s = mkc({ seed: 90210, sheepCount: 20 });
      s.step(DT);
      herd(s, 170); // the same start for both
      s.setCommand('lie_down');
      steps(s, 0.5);
      const n0 = s.run.commands, d0 = { ...s.dog.pos }, ahead0 = nearestAhead(s), g0 = s.computeGCM();
      s.setCommand(cmd);
      let stress = 0, k = 0;
      steps(s, 6, () => {
        stress += meanStress(s);
        k++;
      });
      return { moved: dist(s.dog.pos, d0), ahead0, ahead: nearestAhead(s), flockAway: dist(s.computeGCM(), d0) - dist(g0, d0), stress: stress / k, cmd: s.dog.command, counted: s.run.commands - n0 };
    };
    const lean = run('stand'), walk = run('walk_on');
    expect(lean.cmd).toBe('stand'); // held until the next command
    expect(lean.counted).toBe(1);
    expect(lean.moved).toBeLessThan(5);
    expect(lean.flockAway).toBeGreaterThan(10); // the sheep in front ease away
    expect(lean.ahead).toBeGreaterThan(lean.ahead0);
    expect(walk.moved).toBeGreaterThan(30);
    expect(lean.stress).toBeLessThan(walk.stress);
  });
});

describe('command counting', () => {
  it('Bark, Shove and Stand each count as one command (Quiet Hand / Few words); a held stand repeated is free', () => {
    const s = mkc({ seed: 7, sheepCount: 10, sideObjectiveCount: 0 });
    s.step(DT);
    const n0 = s.run.commands;
    s.setCommand('bark');
    expect(s.run.commands).toBe(n0 + 1);
    s.setCommand('shove');
    expect(s.run.commands).toBe(n0 + 2);
    s.setCommand('stand');
    expect(s.run.commands).toBe(n0 + 3);
    s.setCommand('stand');
    expect(s.run.commands).toBe(n0 + 3);
    // past the allowance, Few words is lost as for any command
    const allow = s.quietAllowance();
    s.sideObjectives = [{ id: 'few_words', state: 'open', label: 'Few words' }];
    for (let k = 0; s.run.commands <= allow && k < 500; k++) s.setCommand(k % 2 ? 'bark' : 'shove');
    expect(s.run.commands).toBeGreaterThan(allow);
    expect(s.sideObjectives[0].state).toBe('lost');
  });
});

// The shepherd pad's traditional verbs (owner 2026-11-20, docs/commands-analysis.md).
describe('Get back', () => {
  it('backs the dog off the sheep, keeps his command, and holds the wider gap on a drive', () => {
    const run = (back: boolean) => {
      const s = mkc({ seed: 1337, sheepCount: 20 });
      s.step(DT);
      herd(s, 200);
      s.setCommand('walk_on');
      steps(s, 6);
      const n0 = s.run.commands, dist0 = s.dog.driveDist;
      if (back) expect(s.setCommand('get_back')).not.toBe(false);
      const live = !!s.dog.back;
      steps(s, s.p.backTime + 0.3);
      return { ahead: nearestAhead(s), live, after: s.dog.back, cmd: s.dog.command, counted: s.run.commands - n0, grew: s.dog.driveDist - dist0 };
    };
    const plain = run(false), backed = run(true);
    expect(backed.live).toBe(true);
    expect(backed.after).toBeNull();
    expect(backed.cmd).toBe('walk_on');
    expect(backed.counted).toBe(1);
    expect(backed.grew).toBeGreaterThan(40);
    expect(backed.ahead).toBeGreaterThan(plain.ahead + 25);
  });

  it('moves a lying dog back and leaves him lying; at heel there is nothing to back off from', () => {
    const s = mkc({ seed: 3, sheepCount: 12 });
    s.step(DT);
    herd(s, 110);
    s.setCommand('lie_down');
    steps(s, 0.5);
    const d0 = { ...s.dog.pos }, g = s.computeGCM();
    s.setCommand('get_back');
    steps(s, s.p.backTime + 0.5);
    expect(s.dog.command).toBe('lie_down');
    expect(dist(s.dog.pos, g)).toBeGreaterThan(dist(d0, g) + 30);
    s.setCommand('that_ll_do');
    const n = s.run.commands;
    expect(s.setCommand('get_back')).toBe(false);
    expect(s.run.commands).toBe(n);
  });
});

describe('Get out and Steady', () => {
  it('get out swings a flank onto a wider ring; off a flank it is refused', () => {
    const run = (out: boolean) => {
      const s = mkc({ seed: 90210, sheepCount: 20 });
      s.step(DT);
      herd(s, 260);
      s.setCommand('come_by');
      steps(s, 0.5);
      if (out) expect(s.setCommand('get_out')).not.toBe(false);
      let sum = 0, k = 0;
      steps(s, 3, () => {
        if (s.dog.command === 'come_by') {
          sum += s.distToHull(s.dog.pos);
          k++;
        }
      });
      return { mean: sum / Math.max(1, k), wide: s.dog.flankWide };
    };
    const tight = run(false), wide = run(true);
    expect(wide.mean).toBeGreaterThan(tight.mean + 20);
    const s = mkc({ seed: 3, sheepCount: 10 });
    s.setCommand('walk_on');
    expect(s.setCommand('get_out')).toBe(false);
    expect(s.dog.flankWide).toBe(false);
    s.setCommand('away');
    s.setCommand('get_out');
    expect(s.dog.flankWide).toBe(true);
    s.setCommand('away', { easy: true }); // the same flank given again stays wide
    expect(s.dog.flankWide).toBe(true);
    s.setCommand('come_by'); // a new flank is a normal one
    expect(s.dog.flankWide).toBe(false);
  });

  it('steady makes a flank gentle and wide, and a drive easy with more room', () => {
    const s = mkc({ seed: 3, sheepCount: 10 });
    s.step(DT);
    s.setCommand('away');
    s.setCommand('steady');
    expect([s.dog.command, s.dog.flankEasy, s.dog.flankWide, s.dog.steady]).toEqual(['away', true, true, true]);
    s.setCommand('walk_on');
    expect(s.dog.steady).toBe(false);
    const dist0 = s.dog.driveDist;
    s.setCommand('steady');
    expect(s.dog.command).toBe('easy');
    expect(s.dog.steady).toBe(true);
    expect(s.dog.driveDist).toBeGreaterThan(dist0 + 20);
    s.setCommand('lie_down');
    expect(s.setCommand('steady')).toBe(false);
    expect(s.dog.command).toBe('lie_down');
  });

  it('walk on and stand come on over the eye fade-in, and lie down never out-presses walk on', () => {
    // a dog lying 60 px behind a tight flock, then told `cmd`: the flock's summed pressure tick by tick
    const rise = (cmd: string, over: Record<string, unknown> = {}) => {
      const s = mkc({ seed: 3, sheepCount: 10, ...over });
      const g = s.computeGCM();
      s.sheep.forEach((a: { pos: V }, i: number) => (a.pos = { x: g.x + (i % 5) * 14, y: g.y + (i > 4 ? 14 : 0) }));
      s.dog.pos = { x: g.x - 70, y: g.y + 7 };
      s.setCommand('lie_down');
      steps(s, 1);
      const sum = () => s.sheep.reduce((n: number, a: { stress: number }) => n + a.stress, 0);
      const lying = sum();
      s.setCommand(cmd);
      const out: number[] = [];
      steps(s, 0.5, () => out.push(sum()));
      return { lying, first: out[0]!, last: out[out.length - 1]! };
    };
    for (const cmd of ['walk_on', 'stand']) {
      const sharp = rise(cmd, { eyeFadeIn: 0 }), soft = rise(cmd);
      expect(sharp.first, cmd).toBeGreaterThan(sharp.lying + 0.5); // without the fade the whole step lands in one tick
      expect(soft.first - soft.lying, cmd).toBeLessThan(0.5 * (sharp.first - sharp.lying)); // with it the first tick is a fraction of that:
      expect(soft.first - soft.lying, cmd).toBeLessThanOrEqual(10 * DT / 0.5 + 1e-9); // no sheep's share may rise faster than 1 per eyeFadeIn (0.5 s)
      expect(soft.last, cmd).toBeGreaterThan(soft.first + 0.3); // …and it keeps coming on
    }
    // the sheep straight ahead of a lying dog feels no more than under walk on (it did at lieDownBlock 1.4)
    const peak = (cmd: string) => {
      const s = mkc({ seed: 3, sheepCount: 10, eyeFadeIn: 0 });
      const g = s.computeGCM();
      s.sheep.forEach((a: { pos: V }) => (a.pos = { x: g.x, y: g.y }));
      s.dog.pos = { x: g.x - 60, y: g.y };
      s.setCommand(cmd);
      s.step(DT);
      return Math.max(...s.sheep.map((a: { stress: number }) => a.stress));
    };
    expect(peak('lie_down')).toBeLessThan(peak('walk_on'));
    expect(peak('lie_down')).toBeLessThan((buildParams(SETTINGS) as Record<string, number>).panicThreshold!);
  });

  it('steady is a little slower than easy, on a drive and on a flank', () => {
    // the dog's top speed over a few seconds of `first` then `then`
    const top = (first: string, then: string, opts: Record<string, unknown> = {}) => {
      const s = mkc({ seed: 3, sheepCount: 10 });
      s.step(DT);
      s.setCommand(first, opts);
      s.setCommand(then, opts);
      let v = 0;
      steps(s, 3, () => (v = Math.max(v, Math.hypot(s.dog.vel.x, s.dog.vel.y))));
      return v;
    };
    const p = buildParams(SETTINGS) as Record<string, number>;
    const walk = Math.min(p.walkSpeed!, p.vMax!);
    expect(p.steadySpeedFrac).toBeLessThan(1);
    expect(top('walk_on', 'easy')).toBeCloseTo(walk * p.easySpeedFrac!, 3);
    expect(top('walk_on', 'steady')).toBeCloseTo(walk * p.easySpeedFrac! * p.steadySpeedFrac!, 3);
    expect(top('away', 'away', { easy: true })).toBeCloseTo(p.dogVMax! * p.flankEasySpeedFrac!, 3);
    expect(top('away', 'steady')).toBeCloseTo(p.dogVMax! * p.flankEasySpeedFrac! * p.steadySpeedFrac!, 3);
  });
});

describe('Stay there', () => {
  it('holds the spot on his feet without the stand\'s extra pressure', () => {
    const run = (cmd: string) => {
      const s = mkc({ seed: 90210, sheepCount: 20 });
      s.step(DT);
      herd(s, 170);
      const d0 = { ...s.dog.pos }, g0 = s.computeGCM();
      s.setCommand(cmd);
      steps(s, 6);
      return { moved: dist(s.dog.pos, d0), flockAway: dist(s.computeGCM(), d0) - dist(g0, d0), cmd: s.dog.command };
    };
    const stay = run('stay_there'), stand = run('stand');
    expect(stay.cmd).toBe('stay_there');
    expect(stay.moved).toBeLessThan(5);
    expect(stay.flockAway).toBeLessThan(stand.flockAway);
  });
});

describe('Look back', () => {
  const split = () => {
    const s = mkc({ seed: 7, sheepCount: 12 });
    s.step(DT);
    const r = s.playRect(), cy = (r.y0 + r.y1) / 2;
    s.sheep.forEach((q: { pos: V; vel: V }, j: number) => {
      const left = j >= 8, k = left ? j - 8 : j;
      q.pos = { x: (left ? r.x0 + 150 : r.x1 - 250) + (k % 4) * 18, y: cy + Math.floor(k / 4) * 18 };
      q.vel = { x: 0, y: 0 };
    });
    Object.assign(s.dog, { pos: { x: (r.x0 + r.x1) / 2, y: cy + 150 }, vel: { x: 0, y: 0 } });
    s.step(DT);
    return s;
  };

  it('takes the group left behind as his flock, and gives it back on a second look back', () => {
    const s = split();
    const whole = s.computeGCM(true);
    const n = s.run.commands;
    expect(s.setCommand('look_back')).not.toBe(false);
    expect(s.dog.work.size).toBe(4);
    expect(s.run.commands).toBe(n + 1);
    s.step(DT);
    const left = s.sheep.slice(8).reduce((a: number, q: { pos: V }) => a + q.pos.x / 4, 0);
    expect(Math.abs(s.gcm.x - left)).toBeLessThan(5); // his centre is theirs
    expect(s.hull.length).toBeLessThanOrEqual(4);
    expect(dist(s.computeGCM(true), whole)).toBeLessThan(5); // the whole flock is still judged as one
    s.setCommand('look_back');
    expect(s.dog.work).toBeNull();
  });

  it('is refused when nobody is left behind, and ends when the group rejoins', () => {
    const one = mkc({ seed: 7, sheepCount: 12 });
    one.step(DT);
    herd(one, 150);
    one.step(DT);
    const n = one.run.commands;
    expect(one.setCommand('look_back')).toBe(false);
    expect(one.run.commands).toBe(n);
    const s = split();
    s.setCommand('look_back');
    const main = s.sheep[0].pos;
    s.sheep.slice(8).forEach((q: { pos: V }, k: number) => (q.pos = { x: main.x - 20 - k * 10, y: main.y }));
    s.step(DT);
    expect(s.dog.work).toBeNull();
  });
});
