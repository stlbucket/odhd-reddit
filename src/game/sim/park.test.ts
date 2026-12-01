// A parked flank point holds when the gate line flips (flock.ts `stepDog`, the flank's park).
// The run is the one Kevin recorded as "dog bug" on sim version 6, 2026-12-01: Pasture, 80 sheep, upright. His last
// away takes the dog round behind a flock that is already going out of the gate. The flank parks at tick 1279, and
// at tick 1287 a sheep goes through and the gate line flips from the far side of the flock to beside the gate. Until
// the fix the parked point followed it: the dog ran straight through the flock to the gate, and back through it when
// the line flipped again, a panic each way.
import { expect, test } from 'vitest';
import { Session } from '../session';
import type { RunInput } from '../runlog';

const INPUTS: RunInput[] = [[0, 'cmd', 'that_ll_do'], [230, 'cmd', 'away'], [467, 'cmd', 'away', { easy: true, pace: 1 }], [1013, 'cmd', 'come_by'], [1161, 'cmd', 'away']];
const TICKS = 1954;
/** The flank parks at tick 1279, some 20 px short of its point. */
const PARKED = 1279;

test('a parked flank does not follow the gate line across the flock: the dog arrives where he parked and goes easy', () => {
  const s = new Session('pasture', 169848, true);
  const dog = s.sim.dog as { pos: { x: number; y: number }; command: string; flankParked: boolean };
  let next = 0, easyAt = -1, far = 0;
  let at = { x: 0, y: 0 };
  for (let t = 0; t < TICKS; t++) {
    while (next < INPUTS.length && INPUTS[next]![0] <= t) s.applyInput(INPUTS[next++]!);
    s.runTicks(1);
    if (t + 1 === PARKED) {
      expect(dog.flankParked).toBe(true);
      at = { ...dog.pos };
    }
    if (t + 1 > PARKED && easyAt < 0) {
      far = Math.max(far, Math.hypot(dog.pos.x - at.x, dog.pos.y - at.y));
      if (dog.command === 'easy') easyAt = t + 1;
    }
  }
  expect(easyAt).toBeGreaterThan(PARKED);
  expect(easyAt).toBeLessThan(PARKED + 60); // within a second: it took 6 seconds and two runs through the flock
  expect(far).toBeLessThan(40);             // he went 290 px from where he parked, to the gate
  expect(s.sim.run.strikes).toBe(0);        // two panics
  expect(s.sim.run.crossed).toBe(0);
});
