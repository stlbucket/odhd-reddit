import { describe, expect, it } from 'vitest';
import { buildParams, FlockSim, SETTINGS } from './index';

// Get In (owner 2026-11-21): the dog runs across the weak spot of a flat group and splits it into two flocklets.
const DT = 1 / 60;
type S = { pos: { x: number; y: number }; vel: { x: number; y: number } };

/** Twenty-six plain sheep, the first twenty placed by `at` and the rest parked far off, and the dog lying at `dog`. */
function field(at: (j: number) => { x: number; y: number }, dog: { x: number; y: number }) {
  const p = buildParams(SETTINGS) as Record<string, unknown>;
  Object.assign(p, { seed: 42, randomSeedOnLoad: false, sheepCount: 26, specials: false, driveGateMax: 0, sideObjectiveCount: 0, obstacleRandom: false, obstacleFreq: 0, bullMax: 0 });
  const sim = new FlockSim(p) as any;
  sim.step(DT);
  (sim.sheep as S[]).forEach((q, j) => { q.pos = j < 20 ? at(j) : { x: 150 + (j - 20) * 10, y: 120 }; q.vel = { x: 0, y: 0 }; });
  sim.setCommand('lie_down');
  Object.assign(sim.dog, { pos: { ...dog }, vel: { x: 0, y: 0 } });
  sim.step(DT);
  return sim;
}
/** A wall two deep and ten long, with a wider gap in the middle of it at x ≈ 566 (ten sheep each side); the dog below it. */
const wall = () => field((j) => ({ x: 500 + (j % 10) * 14 + (j % 10 >= 5 ? 6 : 0), y: 400 + Math.floor(j / 10) * 12 }), { x: 566, y: 460 });
const run = (sim: any, s: number) => { for (let k = 0; k < Math.round(s / DT); k++) sim.step(DT); };

describe('get in', () => {
  it('a round group cannot be split; a flat one can, at its widest gap', () => {
    const round = field((j) => (j < 8 ? { x: 520 + Math.cos(j * Math.PI / 4) * 12, y: 400 + Math.sin(j * Math.PI / 4) * 12 } : { x: 520 + Math.cos(j * Math.PI / 6) * 24, y: 400 + Math.sin(j * Math.PI / 6) * 24 }), { x: 520, y: 460 });
    expect(round.getInTarget()).toBeNull();
    expect(round.getIn()).toBe(false);

    const sim = wall();
    const t = sim.getInTarget() as { sheep: number[]; a: number[]; b: number[]; cut: { x: number; y: number }; flat: number };
    expect(t.flat).toBeGreaterThan(sim.p.getInFlat);
    expect(t.sheep.length).toBe(20);
    expect([t.a.length, t.b.length]).toEqual([10, 10]); // at the wider gap
    expect(Math.abs(t.cut.x - 566)).toBeLessThan(1);
    // out of reach there is no offer
    Object.assign(sim.dog, { pos: { x: 566, y: 412 + sim.p.R_flee + 10 } });
    expect(sim.getInTarget()).toBeNull();
    // too few to leave enough each side
    sim.p.getInMinSide = 11;
    Object.assign(sim.dog, { pos: { x: 566, y: 460 } });
    expect(sim.getInTarget()).toBeNull();
    sim.p.getInMinSide = 2;
    expect(sim.getInTarget()).not.toBeNull();
    // a group of fifteen or fewer that he has not taken is not split
    sim.p.getInMinGroup = 20;
    expect(sim.getInTarget()).toBeNull();
    sim.p.getInMinGroup = 15;
    // nor the entire herd: with the parked sheep gone the wall is every sheep on the field
    sim.sheep.slice(20).forEach((q: { lost: boolean }) => { q.lost = true; });
    expect(sim.getInTarget()).toBeNull();
  });

  it('the dog runs across the gap, the wall is two, and take these and take those are offered on the halves', () => {
    const sim = wall();
    const sheep = sim.sheep as S[];
    const t = sim.getInTarget() as { a: number[]; b: number[]; cut: { x: number; y: number } };
    const before = sim.run.commands, panics = sim.run.panics, strikes = sim.run.strikes;
    sim.p.panicThreshold = 0.05; // the least pressure would panic them
    expect(sim.getIn()).toBe(true);
    expect(sim.run.commands).toBe(before + 1);
    expect(sim.getInTarget()).toBeNull(); // one at a time
    expect(sim.takeTheseTargets()).toEqual([]); // not until he is in the gap
    const halves = [t.a, t.b].map((h) => h.map((i) => sheep[i]!));
    const gap = () => Math.min(...halves[0]!.flatMap((a) => halves[1]!.map((b) => Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y))));
    const gap0 = gap();
    run(sim, 4);
    expect(sim.dog.getIn).toBeNull(); // across, quickly
    expect(sim.run.panics).toBe(panics); // his run through them is not a panic, and no strike
    expect(sim.run.strikes).toEqual(strikes);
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
    Object.assign(sim.dog, { these: true, work: new Set(sim.sheep.slice(0, 20)) }); // the wall is his
    sim.p.getInMinGroup = 30; // taken: the floor for a group he has not taken does not apply
    expect(sim.getInTarget()).not.toBeNull();
    const gone = [0, 1, 2, 10, 11, 12, 7, 8, 9, 19]; // ten left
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
    expect(sim.dog.work.size).toBe(10); // one side of it

    // the cut leaves two sides that can both be taken (takeTheseMin to takeTheseMax each), and both are on offer through the pause
    const even = wall();
    even.sheep[4].pos.x += 5; even.sheep[14].pos.x += 5; // the widest gap is now one column off the middle: eight and twelve
    Object.assign(even.p, { takeTheseMin: 1 });
    expect([even.getInTarget().a.length, even.getInTarget().b.length]).toEqual([8, 12]);
    even.p.takeTheseMin = 10; // …but a side of eight could not be taken: the cut is the middle one
    expect(even.getIn()).toBe(true);
    run(even, 1.3);
    expect(even.choosing()).toBe(true);
    expect((even.takeTheseTargets() as number[][]).map((h) => h.length)).toEqual([10, 10]);
    // a group that cannot give two such sides (here under twice the least) is cut at its widest gap; with fewer than two to take there is no pause
    const odd = wall();
    odd.p.takeTheseMin = 11;
    expect(odd.getIn()).toBe(true);
    run(odd, 1.3);
    expect(odd.split.open).toBe(true);
    expect(odd.choosing()).toBe(false);
    expect(odd.takeTheseTargets()).toEqual([]);
  });

  it('a command before he reaches the gap calls it off; a split nobody takes lapses', () => {
    const sim = wall();
    expect(sim.getIn()).toBe(true);
    sim.setCommand('that_ll_do');
    expect(sim.dog.getIn).toBeNull();
    expect(sim.split).toBeNull();

    const again = wall();
    expect(again.getIn()).toBe(true);
    run(again, 0.5); // he is in the gap: the sides are walking apart, nothing is on offer yet
    expect(again.split.in).toBe(true);
    expect(again.choosing()).toBe(false);
    expect(again.takeTheseTargets()).toEqual([]);
    run(again, 0.8); // they have parted: the takes come up and the field holds still for the choice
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
