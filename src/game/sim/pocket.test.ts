import { describe, expect, it } from 'vitest';
import { buildParams, FlockSim, SETTINGS } from './index';

// Pocketed (owner 2026-11-27): a sheep a walk-on can only pack deeper into a pocket of trees breaks out past the dog.
const DT = 1 / 60;
type V = { x: number; y: number };

/** A pocket of trees open to the left, one ewe in it at (600, 400), the rest of the flock beyond the trees behind her; the dog in the mouth. */
function pocket(wait: number) {
  const p = buildParams(SETTINGS) as Record<string, unknown>;
  Object.assign(p, { seed: 42, randomSeedOnLoad: false, sheepCount: 6, specials: false, driveGateMax: 0, sideObjectiveCount: 0, obstacleRandom: false, obstacleFreq: 0, bullMax: 0, pocketWait: wait });
  const sim = new FlockSim(p) as any;
  sim.step(DT);
  const tree = (x: number, y: number) => ({ x, y, r: 40, kind: 'trees', group: 0, seed: 0 });
  sim.obstacles = [tree(560, 330), tree(630, 335), tree(680, 400), tree(630, 465), tree(560, 470)];
  (sim.sheep as { pos: V; vel: V; boldness: number; kind: string }[]).forEach((q, j) => {
    q.pos = j === 0 ? { x: 600, y: 400 } : { x: 980, y: 340 + j * 20 };
    q.vel = { x: 0, y: 0 };
    q.kind = 'ewe';
    if (j === 0) q.boldness = 0.2;
  });
  Object.assign(sim.dog, { pos: { x: 520, y: 400 }, vel: { x: 0, y: 0 }, facing: 0, intensity: 1 });
  return sim;
}
/** Hold the dog at the mouth, pressing as `verb` does, for `s` seconds; says whether the ewe was ever flushed and how far left she got. */
function press(sim: any, verb: string, s: number) {
  let flushed = false, panicked = false, minX = Infinity;
  for (let k = 0; k < Math.round(s / DT); k++) {
    Object.assign(sim.dog, { command: verb, pos: { x: 520, y: 400 }, vel: { x: 0, y: 0 }, facing: 0, intensity: 1 });
    sim.step(DT);
    const e = sim.sheep[0];
    flushed ||= e.flushT > 0;
    panicked ||= e.panic;
    minX = Math.min(minX, e.pos.x);
  }
  return { flushed, panicked, minX, at: { ...sim.sheep[0].pos } as V };
}

describe('a sheep in a pocket of trees', () => {
  it('stays packed in with the rule off', () => {
    const r = press(pocket(0), 'walk_on', 8);
    expect(r.flushed).toBe(false);
    expect(r.at.x).toBeGreaterThan(590);
  });

  it('is flushed by a walk-on: out of the mouth, past the dog and into the field, with no panic', () => {
    const r = press(pocket(1), 'walk_on', 8);
    expect(r.flushed).toBe(true);
    expect(r.minX).toBeLessThan(520); // past him
    expect(Math.hypot(r.at.x - 520, r.at.y - 400)).toBeGreaterThan(100); // and well off him
    expect(r.panicked).toBe(false);
  });

  it('is not flushed by a dog that only stands or lies there', () => {
    expect(press(pocket(1), 'stand', 8).flushed).toBe(false);
    expect(press(pocket(1), 'lie_down', 8).flushed).toBe(false);
  });
});
