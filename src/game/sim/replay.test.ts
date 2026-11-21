// SC-18 / FO-1 from test/sim.test.cjs: the flock and dog physics replay the run recorded in
// test/golden-replay.json exactly (sha256 of every sheep + dog position after a 40 s driven run).
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildParams, FlockSim, SETTINGS } from './index';

const DT = 1 / 60;
const GOLDEN = fileURLToPath(new URL('../../../test/golden-replay.json', import.meta.url));
const gold = JSON.parse(readFileSync(GOLDEN, 'utf8')) as { digest: Record<string, string> };

// mkc() in test/sim.test.cjs: a course from the schema params plus overrides.
function mkc(over: Record<string, unknown>): FlockSim {
  const p = buildParams(SETTINGS);
  Object.assign(p, { obstacleRandom: false, obstacleFreq: 0, driveGateMax: 0, specials: false, sideObjectiveCount: 0, bullMax: 0 }, over);
  return new FlockSim(p);
}

describe('golden replay', () => {
  it.each([3, 1337, 90210])('SC-18 seed %i replays the recorded 40 s run exactly', (seed) => {
    // The recording predates the 2026-11-20 pressure pass (lie-down block 1.4 → 1, the eye fade-in): with those
    // two settings put back the physics must still match it bit for bit.
    const a = mkc({ seed, sheepCount: 40, obstacleFreq: 3, lieDownBlock: 1.4, eyeFadeIn: 0 });
    const cmds = ['away', 'walk_on', 'come_by', 'easy', 'lie_down', 'walk_on'];
    for (let k = 0; k < 60 * 40; k++) {
      if (k % 240 === 0) a.setCommand(cmds[(k / 240) % 6]);
      a.step(DT);
    }
    const state = a.sheep.map((q: { pos: { x: number; y: number } }) => [q.pos.x, q.pos.y]).concat([[a.dog.pos.x, a.dog.pos.y]]);
    const digest = createHash('sha256').update(JSON.stringify(state)).digest('hex');
    expect(digest).toBe(gold.digest[String(seed)]);
  });

  it('FO-1 gates + specials + side objectives ON still lay the same gate, obstacles and flock', () => {
    for (const seed of [3, 1337, 90210, 42]) {
      const a = mkc({ seed, sheepCount: 40, obstacleFreq: 3, driveGateMax: 2, driveGateChance: 1, specials: true, lambChance: 0, sideObjectiveCount: 2 });
      const b = mkc({ seed, sheepCount: 40, obstacleFreq: 3 });
      expect([a.gate.x, a.gate.y]).toEqual([b.gate.x, b.gate.y]);
      for (let i = 0; i < 40; i++) expect(a.sheep[i].pos).toEqual(b.sheep[i].pos);
      const real = a.obstacles.filter((o: { kind: string }) => o.kind !== 'hurdle');
      expect(real.map((o: { x: number }) => o.x)).toEqual(b.obstacles.map((o: { x: number }) => o.x));
    }
  });
});
