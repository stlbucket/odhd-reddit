// G6 (owner 2026-11-26): the dog crosses the stream at the gate and the rush busts up (flock.ts `updateCross`).
// The run is the one Kevin recorded as "bad-cross-0:25" on sim version 4: Pasture, 80 sheep, upright; a come by
// gathers them, they trot for the gate, and a second come by takes the dog between them and the mouth. On version 4
// all 80 went out past him in 25 seconds.
import { expect, test } from 'vitest';
import { Session } from '../session';
import type { RunInput } from '../runlog';

const INPUTS: RunInput[] = [[0, 'cmd', 'that_ll_do'], [256, 'cmd', 'come_by'], [1008, 'cmd', 'come_by']];
const TICKS = 1488;

function play(tune?: (s: Session) => void): Session {
  const s = new Session('pasture', 409363, true);
  tune?.(s);
  let next = 0;
  for (let t = 0; t < TICKS; t++) {
    while (next < INPUTS.length && INPUTS[next]![0] <= t) s.applyInput(INPUTS[next++]!);
    s.runTicks(1);
  }
  return s;
}
const out = (s: Session): number => s.sim.sheep.filter((sh: { through: boolean }) => sh.through).length;

test('the dog across the stream busts the rush up: they bolt off him and the gate draws nobody', () => {
  const s = new Session('pasture', 409363, true);
  let next = 0, at = -1, before = 0, bolting = 0, events = 0;
  for (let t = 0; t < TICKS; t++) {
    while (next < INPUTS.length && INPUTS[next]![0] <= t) s.applyInput(INPUTS[next++]!);
    s.runTicks(1);
    for (const ev of s.sim.scoreEvents) if (ev.kind === 'cross') events++;
    s.sim.scoreEvents.length = 0;
    if (at < 0 && s.sim.run.crossed === 1) {
      at = t;
      before = out(s);
      const d = s.sim.dog.pos;
      for (const sh of s.sim.sheep) {
        if (!(sh.boltT > 0)) continue;
        bolting++;
        expect(sh.trot, 'a bolting sheep has left the trot').toBe(false);
        expect(sh.committed).toBe(false);
        // off the dog, within the scatter either side of straight away
        const ax = sh.pos.x - d.x, ay = sh.pos.y - d.y, al = Math.hypot(ax, ay);
        expect((sh.turnDir.x * ax + sh.turnDir.y * ay) / al).toBeGreaterThan(Math.cos((s.sim.p.crossScatterDeg + 1) * Math.PI / 180));
      }
      expect(s.sim.crossT).toBe(s.sim.p.crossShy);
    }
    if (at >= 0 && s.sim.crossT > 0) for (const sh of s.sim.sheep) if (!sh.through) expect(sh.gatePullNext, 'the gate draws nobody while it is shy').toBe(0);
  }
  expect(at).toBeGreaterThan(1008); // after the second come by
  expect(at).toBeLessThan(1100);
  expect(events).toBe(1);
  expect(bolting).toBeGreaterThanOrEqual(s.sim.p.crossMin);
  expect(s.sim.run.crossed).toBe(1);
  expect(s.sim.run.finished).toBe(false);
  expect(before, 'few were out when he crossed').toBeLessThan(12);
  expect(out(s)).toBeLessThan(40); // (version 4: all 80, and the run over)
});

test('with the rule off the run goes as it was recorded', () => {
  const s = play((x) => { x.sim.p.crossMin = 0; });
  expect(out(s)).toBe(80);
  expect(s.sim.run.crossed).toBe(0);
  expect(s.runLog().claimed.score).toBe(604641);
});
