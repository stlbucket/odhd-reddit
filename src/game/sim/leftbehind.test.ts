// A flank given while sheep are in the gate's mouth ends behind the sheep still to be brought (flock.ts `oldLine`).
// The run is the one Kevin recorded as "Pasture-0:38" on sim version 6, 2026-12-02: Pasture, 80 sheep, upright. A walk
// on takes the main body to the gate and leaves a group of 15 idle in the far corner. With a sheep in the mouth the
// gate line was the old one, behind the middle of them all: open ground between the two, where the dog stood. His away
// went 5 degrees and turned to easy in under a second, and so did the five after it.
import { expect, test } from 'vitest';
import { Session } from '../session';
import type { RunInput } from '../runlog';

const INPUTS: RunInput[] = [[0, 'cmd', 'that_ll_do'], [135, 'cmd', 'come_by'], [1031, 'cmd', 'away'], [1307, 'cmd', 'walk_on'], [1786, 'cmd', 'away']];
const AWAY = 1786;
const TICKS = 2265;

test('an away with the main body going out takes the dog round behind the group left behind', () => {
  const s = new Session('pasture', 127316, true);
  const dog = s.sim.dog as { pos: { x: number; y: number }; command: string };
  const gate = s.sim.gate as { x: number; y: number };
  let next = 0, easyAt = -1;
  for (let t = 0; t < TICKS && easyAt < 0; t++) {
    while (next < INPUTS.length && INPUTS[next]![0] <= t) s.applyInput(INPUTS[next++]!);
    s.runTicks(1);
    if (t > AWAY && dog.command === 'easy') easyAt = t + 1;
  }
  expect(easyAt).toBeGreaterThan(AWAY + 180); // a flank of 4 seconds: it was over in one
  const from = (p: { x: number; y: number }): number => Math.hypot(p.x - gate.x, p.y - gate.y);
  let left = 0;
  for (const sh of s.sim.sheep as { pos: { x: number; y: number }; through: boolean; down: boolean; committed: boolean; gatePull: number }[]) {
    if (sh.through || sh.down || sh.committed || sh.gatePull > 0) continue;
    left++;
    expect(from(sh.pos), 'the dog is behind every sheep the gate is not drawing').toBeLessThan(from(dog.pos));
  }
  expect(left).toBeGreaterThanOrEqual(10);
  expect(s.sim.run.strikes).toBe(0);
});
