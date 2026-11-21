import { describe, expect, it } from 'vitest';
import { buildParams, FlockSim, SETTINGS } from './index';

// Get In (owner 2026-11-21): the dog runs across the weak spot of a flat group and splits it into two flocklets.
const DT = 1 / 60;
type S = { pos: { x: number; y: number }; vel: { x: number; y: number } };

/** Twenty-four plain sheep, the first eighteen placed by `at` and the rest parked far off, and the dog lying at `dog`. */
function field(at: (j: number) => { x: number; y: number }, dog: { x: number; y: number }) {
  const p = buildParams(SETTINGS) as Record<string, unknown>;
  Object.assign(p, { seed: 42, randomSeedOnLoad: false, sheepCount: 24, specials: false, driveGateMax: 0, sideObjectiveCount: 0, obstacleRandom: false, obstacleFreq: 0, bullMax: 0 });
  const sim = new FlockSim(p) as any;
  sim.step(DT);
  (sim.sheep as S[]).forEach((q, j) => { q.pos = j < 18 ? at(j) : { x: 150 + (j - 18) * 10, y: 120 }; q.vel = { x: 0, y: 0 }; });
  sim.setCommand('lie_down');
  Object.assign(sim.dog, { pos: { ...dog }, vel: { x: 0, y: 0 } });
  sim.step(DT);
  return sim;
}
/** A wall two deep and nine long, with a wider gap in it at x ≈ 552 (eight sheep one side, ten the other); the dog below it. */
const wall = () => field((j) => ({ x: 500 + (j % 9) * 14 + (j % 9 >= 4 ? 6 : 0), y: 400 + Math.floor(j / 9) * 12 }), { x: 552, y: 460 });
const run = (sim: any, s: number) => { for (let k = 0; k < Math.round(s / DT); k++) sim.step(DT); };

describe('get in', () => {
  it('a round group cannot be split; a flat one can, at its widest gap', () => {
    const round = field((j) => (j < 6 ? { x: 520 + Math.cos(j * Math.PI / 3) * 10, y: 400 + Math.sin(j * Math.PI / 3) * 10 } : { x: 520 + Math.cos(j * Math.PI / 6) * 24, y: 400 + Math.sin(j * Math.PI / 6) * 24 }), { x: 520, y: 460 });
    expect(round.getInTarget()).toBeNull();
    expect(round.getIn()).toBe(false);

    const sim = wall();
    const t = sim.getInTarget() as { sheep: number[]; a: number[]; b: number[]; cut: { x: number; y: number }; flat: number };
    expect(t.flat).toBeGreaterThan(sim.p.getInFlat);
    expect(t.sheep.length).toBe(18);
    expect([t.a.length, t.b.length]).toEqual([8, 10]); // at the wider gap
    expect(Math.abs(t.cut.x - 552)).toBeLessThan(1);
    // out of reach there is no offer
    Object.assign(sim.dog, { pos: { x: 552, y: 412 + sim.p.R_flee + 10 } });
    expect(sim.getInTarget()).toBeNull();
    // too few to leave enough each side
    sim.p.getInMinSide = 10;
    Object.assign(sim.dog, { pos: { x: 552, y: 460 } });
    expect(sim.getInTarget()).toBeNull();
    sim.p.getInMinSide = 2;
    expect(sim.getInTarget()).not.toBeNull();
    // a group of fifteen or fewer that he has not taken is not split
    sim.p.getInMinGroup = 18;
    expect(sim.getInTarget()).toBeNull();
    sim.p.getInMinGroup = 15;
    // nor the entire herd: with the parked sheep gone the wall is every sheep on the field
    sim.sheep.slice(18).forEach((q: { lost: boolean }) => { q.lost = true; });
    expect(sim.getInTarget()).toBeNull();
  });

  it('the dog runs across the gap, the wall is two, and take these and take those are offered on the halves', () => {
    const sim = wall();
    const sheep = sim.sheep as S[];
    const t = sim.getInTarget() as { a: number[]; b: number[]; cut: { x: number; y: number } };
    const before = sim.run.commands;
    expect(sim.getIn()).toBe(true);
    expect(sim.run.commands).toBe(before + 1);
    expect(sim.getInTarget()).toBeNull(); // one at a time
    expect(sim.takeTheseTargets()).toEqual([]); // not until he is in the gap
    const halves = [t.a, t.b].map((h) => h.map((i) => sheep[i]!));
    const gap = () => Math.min(...halves[0]!.flatMap((a) => halves[1]!.map((b) => Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y))));
    const gap0 = gap();
    run(sim, 4);
    expect(sim.dog.getIn).toBeNull(); // across, quickly
    expect(sim.dog.pos.y).toBeLessThan(400); // on the far side of the wall
    expect(Math.abs(sim.dog.pos.x - t.cut.x)).toBeLessThan(15);
    expect(sim.dog.command).toBe('lie_down');
    expect(sim.run.commands).toBe(before + 1); // his drop is his own
    const on = sim.takeTheseTargets() as number[][];
    expect(on.length).toBe(2);
    expect(on.map((h) => h.slice().sort((a, b) => a - b)).sort((a, b) => a[0]! - b[0]!)).toEqual([t.a, t.b].map((h) => h.slice().sort((a, b) => a - b)).sort((a, b) => a[0]! - b[0]!));
    expect(sim.takeThisTarget()).toBe(-1);
    // the two sides ignore each other, and part
    const i = t.a[0]!;
    expect((sim.ownSide(i, sim.neighborsOf(i)) as { j: number }[]).some((n) => t.b.includes(n.j))).toBe(false);
    run(sim, 2);
    expect(gap()).toBeGreaterThan(gap0 + 15);
    // take those: the further half is his flock, and the split is settled
    const those = (sim.takeTheseTargets() as number[][])[1]!;
    expect(sim.takeThese(1)).toBe(true);
    expect(sim.split).toBeNull();
    expect(sim.dog.these).toBe(true);
    expect([...sim.dog.work].map((q) => sheep.indexOf(q as S)).sort((a, b) => a - b)).toEqual(those.slice().sort((a, b) => a - b));
  });

  it('a taken flocklet: over ten sheep it can be split, and the press lets it go; ten or fewer cannot', () => {
    const sim = wall();
    Object.assign(sim.dog, { these: true, work: new Set(sim.sheep.slice(0, 18)) }); // the wall is his
    sim.p.getInMinGroup = 30; // taken: the floor for a group he has not taken does not apply
    expect(sim.getInTarget()).not.toBeNull();
    const gone = [0, 1, 9, 10, 5, 6, 14, 15]; // ten left
    gone.forEach((i) => { sim.sheep[i].lost = true; });
    expect(sim.getInTarget()).toBeNull();
    expect(sim.getIn()).toBe(false);
    expect(sim.dog.these).toBe(true);
    gone.forEach((i) => { sim.sheep[i].lost = false; });
    expect(sim.getIn()).toBe(true);
    expect(sim.dog.these).toBe(false); // nothing is taken until a half is: no leave these beside the two takes
    expect(sim.dog.work).toBeNull();
    run(sim, 4);
    expect(sim.takeTheseTargets().length).toBe(2);
    expect(sim.takeThese(0)).toBe(true);
    expect(sim.dog.these).toBe(true);
    expect([8, 10]).toContain(sim.dog.work.size); // one side of it

    // only a side of takeTheseMax or fewer is offered
    const big = wall();
    big.p.takeTheseMax = 9;
    expect(big.getIn()).toBe(true);
    run(big, 4);
    expect((big.takeTheseTargets() as number[][]).map((h) => h.length)).toEqual([8]);
  });

  it('a command before he reaches the gap calls it off; a split nobody takes lapses', () => {
    const sim = wall();
    expect(sim.getIn()).toBe(true);
    sim.setCommand('that_ll_do');
    expect(sim.dog.getIn).toBeNull();
    expect(sim.split).toBeNull();

    const again = wall();
    expect(again.getIn()).toBe(true);
    run(again, 0.6); // he is in the gap: the field holds still for the choice
    expect(again.choosing()).toBe(true);
    expect(again.takeTheseTargets().length).toBe(2);
    const at = { ...again.dog.pos }, clock = again.run.t;
    run(again, 1);
    expect(again.dog.pos).toEqual(at);
    expect(again.run.t).toBe(clock);
    again.setCommand('lie_down'); // a command now leaves the split on offer
    expect(again.choosing()).toBe(false); // …and ends the pause
    expect(again.takeTheseTargets().length).toBe(2);
    run(again, again.p.getInHold + 0.5);
    expect(again.split).toBeNull();
  });
});
