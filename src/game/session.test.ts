import { describe, expect, it } from 'vitest';
import { commandLabel } from '../ui/format';
import { commandKey } from './audio/rules';
import { MODES, modeParams, parseMode, SMALL_FIELD, TUTORIAL2_GAP, TUTORIAL3_INSET } from './modes';
import { displayCommand, Session } from './session';
import { assault } from './sim';
import { dogCamPose, dogEyeDir, handlerCamPose, homePose } from './view/camera';
import { outlinePoints } from './view/overlays';

/** FNV-1a hash of a string as 8 hex digits: a cheap fingerprint of the game state. */
function fingerprint(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16).padStart(8, '0');
}

const hash = (s: Session) => fingerprint(JSON.stringify(s.bodies()));

describe('modes', () => {
  it('parses ?mode= and lays each mode out as its prototype page did', () => {
    expect(parseMode('assault')).toBe('assault');
    expect(parseMode('nope')).toBeNull();
    expect(parseMode(null)).toBeNull();
    expect(modeParams('pasture', 7).driveGateMax).toBe(0);
    const c = modeParams('competition', 7);
    expect([c.course, c.sheepCount, c.seed]).toEqual(['competition', 8, 7]);
    expect(modeParams('assault', 7).driveGateMax).toBe(modeParams('assault', 8).driveGateMax);
    // fresh objects: the sim writes into params (goal), modes must not share them
    expect(modeParams('pasture', 1)).not.toBe(modeParams('pasture', 1));
  });
});

describe('Session', () => {
  it('is deterministic for a seed, and reset() replays it exactly', () => {
    const a = new Session('pasture', 42);
    const b = new Session('pasture', 42);
    a.issue('away');
    b.issue('away');
    a.runTicks(240);
    b.runTicks(240);
    expect(hash(a)).toBe(hash(b));
    const first = hash(a);
    a.runTicks(60);
    a.reset(42);
    expect(a.tick).toBe(0);
    a.issue('away');
    a.runTicks(240);
    expect(hash(a)).toBe(first);
    expect(hash(new Session('pasture', 43))).not.toBe(hash(new Session('pasture', 42)));
  });

  it('calls the dog off once the run is over, without adding to the run that was kept', () => {
    const s = new Session('pasture', 7);
    s.issue('come_by');
    s.runTicks(120);
    expect(s.callOff()).toBe(false); // the run is still on: nothing happens
    expect(s.sim.dog.command).not.toBe('that_ll_do');
    s.finishRun();
    const kept = JSON.stringify(s.lastRun);
    const inputs = s.runLog().inputs.length;
    expect(s.callOff()).toBe(true);
    expect(s.sim.dog.command).toBe('that_ll_do');
    expect(s.runLog().inputs.length).toBe(inputs); // not an input of the run
    expect(JSON.stringify(s.lastRun)).toBe(kept);
  });

  it('advances in whole fixed ticks of real time, none while paused', () => {
    const s = new Session('pasture', 1);
    s.advance(0.1);
    expect(s.tick).toBe(6);
    s.paused = true;
    s.advance(1);
    expect(s.tick).toBe(6);
    s.paused = false;
    s.advance(0.25); // a clamped long frame: every tick it covers runs (the prototype dropped none)
    expect(s.tick).toBe(21);
  });

  it('maps the pad variants onto sim verbs and shows them lit', () => {
    const s = new Session('pasture', 5);
    const seen: string[] = [];
    s.onCommand((_sim, cmd, opts) => seen.push(`${cmd}${opts.easy ? '+easy' : ''}${opts.side ? `@${opts.side}` : ''}${opts.impulse ? `!${opts.impulse}` : ''}`));
    s.issue('come_by_easy');
    expect(s.sim.dog.flankEasy).toBe(true);
    expect(displayCommand(s.sim.dog)).toBe('come_by_easy');
    s.issue('lie_down_left');
    expect(displayCommand(s.sim.dog)).toBe('lie_down_left');
    s.issue('walk_on', 'bark');
    expect(s.sim.dog.command).toBe('walk_on');
    expect(seen).toEqual(['come_by+easy', 'lie_down@-1', 'walk_on!bark']);
    expect(s.issue('battle_stations')).toBe(false); // not on a pasture
  });

  it('takes Bark, Shove and Stand (was Lean) to the sim, with the labels the shepherd speaks', () => {
    const s = new Session('competition', 11);
    s.runTicks(10);
    const said: string[] = [];
    s.onCommand((sim, cmd, opts) => said.push(commandLabel(sim.dog.command, cmd, opts)));
    s.issue('walk_on');
    const n0 = s.sim.run.commands;
    s.issue('bark', 'lean'); // a Shift / Alt click carries no impulse into the verbs of their own
    expect(s.sim.dog.bark).not.toBeNull();
    expect(s.sim.dog.impulse).toBeNull();
    expect(s.sim.dog.command).toBe('walk_on');
    expect(s.state().command).toBe('bark');
    s.runTicks(90);
    expect(s.state().command).toBe('walk_on');
    s.issue('shove');
    expect(s.state().command).toBe('shove');
    s.runTicks(150);
    expect(s.sim.dog.shove).toBeNull();
    s.issue('stand');
    expect(s.sim.dog.command).toBe('stand');
    expect(s.state().command).toBe('stand');
    expect(s.sim.run.commands - n0).toBe(3);
    expect(said).toEqual(['WALK ON', 'BARK', 'SHOVE', 'STAND']);
    expect(said.map(commandKey)).toEqual(['Shepherd.Command.WalkOn', 'Shepherd.Command.Bark', 'Shepherd.Command.Shove', 'Shepherd.Command.Stand']);
  });

  it('tells strike listeners about every strike (the dog whines on them) without changing what counts', () => {
    const s = new Session('pasture', 7);
    const seen: [string, boolean][] = [];
    s.onStrike((_sim, reason, counted) => seen.push([reason, counted]));
    s.runTicks(60);
    expect(s.sim.strike('injury', 0, 0)).toBe(true);
    expect(s.sim.strike('slam', 0, 0)).toBe(false); // inside strikeCooldown
    expect(seen).toEqual([
      ['injury', true],
      ['slam', false],
    ]);
    expect(s.sim.run.strikes).toBe(1);
    s.setMode('assault', 7); // a new sim is wrapped too
    s.runTicks(60);
    s.sim.strike('mortar', 0, 0);
    expect(seen.at(-1)).toEqual(['mortar', true]);
  });

  it('the demo handler drives the dog (before each sim step) and pens a competition flock', () => {
    const s = new Session('competition', 7);
    const cmds: string[] = [];
    s.onCommand((_sim, cmd) => cmds.push(cmd));
    s.setDemo(true);
    let ticks = 0;
    while (!s.sim.run.finished && ticks < 60 * 600) {
      s.runTicks(60);
      ticks += 60;
    }
    const st = s.state();
    expect(st.finished).toBe(true);
    expect(st.won).toBe(true);
    expect(st.penned).toBe(st.sheep);
    expect(st.sheep).toBe(8);
    expect(cmds.length).toBeGreaterThan(3);
    expect(s.demoRun).toBe(s.sim.run); // a demo run is never saved as a best
  }, 120_000);

  it('sheep jerky: the pasture with two or three of every special kind', () => {
    expect(parseMode('jerky')).toBe('jerky');
    expect(modeParams('jerky', 7).driveGateMax).toBe(0);
    const totals: Record<string, Set<number>> = {};
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const sheep = new Session('jerky', seed).sim.sheep as { kind: string; mother: number }[];
      const n: Record<string, number> = {};
      for (const q of sheep) n[q.kind] = (n[q.kind] ?? 0) + 1;
      for (const kind of ['golden', 'lamb', 'ram', 'black', 'bell', 'yearling']) {
        expect(n[kind], `${kind} seed ${seed}`).toBeGreaterThanOrEqual(2);
        expect(n[kind], `${kind} seed ${seed}`).toBeLessThanOrEqual(3);
        (totals[kind] ??= new Set()).add(n[kind]!);
      }
      const mothers = sheep.filter((q) => q.kind === 'lamb').map((q) => q.mother);
      expect(new Set(mothers).size).toBe(mothers.length); // a mother of its own each
      for (const m of mothers) expect(sheep[m]!.kind).toBe('ewe');
    }
    expect(Object.values(totals).some((v) => v.size === 2)).toBe(true); // both 2 and 3 turn up
    const kinds = (s: Session) => (s.sim.sheep as { kind: string }[]).map((q) => q.kind).join();
    expect(kinds(new Session('jerky', 42))).toBe(kinds(new Session('jerky', 42)));
    expect((new Session('pasture', 42).sim.sheep as { kind: string }[]).filter((q) => q.kind === 'golden').length).toBeLessThanOrEqual(1);
  });

  it('assault: the wolves arrive after the delay; battle stations needs a wolf in a gun’s sights', () => {
    const s = new Session('assault', 11);
    expect(assault.run).toBe(s.sim.run);
    expect(assault.guns.length).toBeGreaterThan(0);
    expect(s.issue('battle_stations')).toBe(false);
    s.runTicks(60 * 40);
    expect(s.state().assault?.teams).toBeGreaterThan(0);
    // a mode switch leaves the assault behind
    s.setMode('pasture', 11);
    expect(s.state().assault).toBeUndefined();
  }, 60_000);
});

describe('view maths', () => {
  it('the special sheep games have a field of about half the area, and the camera closes in to match', () => {
    const full = modeParams('pasture', 1) as { canvasW: number; canvasH: number };
    expect(SMALL_FIELD).toEqual(['standoff', 'golden', 'lamb', 'black', 'bell', 'yearling']);
    for (const mode of MODES) {
      const p = modeParams(mode, 1) as { canvasW: number; canvasH: number };
      const share = (p.canvasW * p.canvasH) / (full.canvasW * full.canvasH);
      if (mode === 'tutorial' || mode === 'tutorial4') { expect(share, mode).toBe(0.25); continue; } // the Training Paddock: a quarter (below)
      if (mode !== 'tutorial2' && mode !== 'tutorial3' && mode !== 'tutorial5' && !SMALL_FIELD.includes(mode)) { expect(share, mode).toBe(1); continue; } // the Training Field and the Training Corners: half, as theirs is
      expect(share, mode).toBeGreaterThan(0.45);
      expect(share, mode).toBeLessThan(0.55);
      expect(p.canvasW / p.canvasH, mode).toBeCloseTo(full.canvasW / full.canvasH, 1); // the same shape
      const far = homePose(full.canvasW, full.canvasH, 50, 16 / 9), near = homePose(p.canvasW, p.canvasH, 50, 16 / 9);
      expect(near.pos[1] / far.pos[1], mode).toBeCloseTo(p.canvasH / full.canvasH, 1); // the camera's height follows the field
      const sim = new Session(mode, 3).sim, r = sim.playRect() as { x0: number; y0: number; x1: number; y1: number };
      for (const q of sim.sheep as { pos: { x: number; y: number } }[]) expect(q.pos.x >= r.x0 && q.pos.x <= r.x1 && q.pos.y >= r.y0 && q.pos.y <= r.y1, mode).toBe(true);
    }
  });
  it('the Training Paddock: a quarter of the field, five plain ewes in the middle of it, no obstacle and no bull, on either field and any seed', () => {
    for (const upright of [false, true]) {
      const full = modeParams('pasture', 1, upright) as { canvasW: number; canvasH: number };
      for (const seed of [1, 2, 3, 99, 568224]) {
        const sim = new Session('tutorial', seed, upright).sim;
        const p = sim.p as { canvasW: number; canvasH: number };
        expect((p.canvasW * p.canvasH) / (full.canvasW * full.canvasH)).toBeCloseTo(0.25, 1);
        const sheep = sim.sheep as { kind: string; group: number; pos: { x: number; y: number } }[];
        expect(sheep.map((q) => q.kind)).toEqual(['ewe', 'ewe', 'ewe', 'ewe', 'ewe']);
        expect(new Set(sheep.map((q) => q.group)).size).toBe(1);
        const r = sim.playRect() as { x0: number; y0: number; x1: number; y1: number };
        for (const q of sheep) expect(Math.hypot(q.pos.x - (r.x0 + r.x1) / 2, q.pos.y - (r.y0 + r.y1) / 2)).toBeLessThan(60);
        expect([(sim.obstacles as unknown[]).length, (sim.bulls as unknown[]).length]).toEqual([0, 0]);
      }
    }
  });
  it('the Training Field: half of the field, two groups of five plain ewes in the middle of it and apart, side by side as the gate sees them, no obstacle and no bull', () => {
    for (const upright of [false, true]) {
      const full = modeParams('pasture', 1, upright) as { canvasW: number; canvasH: number };
      for (const seed of [1, 2, 3, 99, 568224]) {
        const sim = new Session('tutorial2', seed, upright).sim;
        const p = sim.p as { canvasW: number; canvasH: number };
        expect((p.canvasW * p.canvasH) / (full.canvasW * full.canvasH)).toBeCloseTo(0.5, 1);
        const sheep = sim.sheep as { kind: string; group: number; pos: { x: number; y: number } }[];
        expect(sheep.map((q) => q.kind)).toEqual(Array(10).fill('ewe'));
        expect(sheep.map((q) => q.group)).toEqual([0, 0, 0, 0, 0, 1, 1, 1, 1, 1]);
        const r = sim.playRect() as { x0: number; y0: number; x1: number; y1: number };
        const mid = (g: number) => { const of = sheep.filter((q) => q.group === g); return { x: of.reduce((a, q) => a + q.pos.x, 0) / 5, y: of.reduce((a, q) => a + q.pos.y, 0) / 5 }; };
        const a = mid(0), b = mid(1), gate = sim.gate as { tx: number; ty: number };
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(TUTORIAL2_GAP - 40); // apart: no sheep of one within reach of the other
        expect(Math.abs((b.x - a.x) * gate.tx + (b.y - a.y) * gate.ty)).toBeGreaterThan(TUTORIAL2_GAP - 40); // along the gate's wall
        expect(Math.hypot((a.x + b.x) / 2 - (r.x0 + r.x1) / 2, (a.y + b.y) / 2 - (r.y0 + r.y1) / 2)).toBeLessThan(30); // about the middle
        for (const q of sheep) expect(q.pos.x > r.x0 + 60 && q.pos.x < r.x1 - 60 && q.pos.y > r.y0 + 60 && q.pos.y < r.y1 - 60).toBe(true);
        expect([(sim.obstacles as unknown[]).length, (sim.bulls as unknown[]).length]).toEqual([0, 0]);
      }
    }
  });
  it("the Ram's Paddock: a quarter of the field, six plain ewes and one ram in one group in the middle of it, no obstacle and no bull", () => {
    for (const upright of [false, true]) {
      const full = modeParams('pasture', 1, upright) as { canvasW: number; canvasH: number };
      for (const seed of [1, 2, 3, 99, 568224]) {
        const sim = new Session('tutorial4', seed, upright).sim;
        const p = sim.p as { canvasW: number; canvasH: number };
        expect((p.canvasW * p.canvasH) / (full.canvasW * full.canvasH)).toBeCloseTo(0.25, 1);
        const sheep = sim.sheep as { kind: string; group: number; pos: { x: number; y: number } }[];
        expect(sheep.map((q) => q.kind).sort()).toEqual(['ewe', 'ewe', 'ewe', 'ewe', 'ewe', 'ewe', 'ram']);
        expect(new Set(sheep.map((q) => q.group)).size).toBe(1);
        const r = sim.playRect() as { x0: number; y0: number; x1: number; y1: number };
        for (const q of sheep) expect(Math.hypot(q.pos.x - (r.x0 + r.x1) / 2, q.pos.y - (r.y0 + r.y1) / 2)).toBeLessThan(60);
        expect([(sim.obstacles as unknown[]).length, (sim.bulls as unknown[]).length]).toEqual([0, 0]);
      }
    }
  });
  it("the Bulls' Field: the Training Corners, and two bulls who cross the field, each on a walk of his own", () => {
    for (const upright of [false, true]) {
      for (const seed of [1, 2, 3, 15, 19, 99, 568224]) {
        const s = new Session('tutorial5', seed, upright);
        const sim = s.sim;
        const corners = new Session('tutorial3', seed, upright).sim;
        // the same field and the same flock, sheep for sheep
        expect([sim.p.canvasW, sim.p.canvasH]).toEqual([corners.p.canvasW, corners.p.canvasH]);
        const at = (q: { pos: { x: number; y: number }; kind: string }) => [q.pos.x, q.pos.y, q.kind];
        expect((sim.sheep as Parameters<typeof at>[0][]).map(at)).toEqual((corners.sheep as Parameters<typeof at>[0][]).map(at));
        expect(sim.sheep).toHaveLength(20);
        expect([(sim.obstacles as unknown[]).length, (sim.bulls as unknown[]).length]).toEqual([0, 2]);
        // the bulls (sim/flock.ts CROSS_BULLS). Along the gate's wall, `side`, and from it toward the far wall, `up`, both from the field's middle
        const gt = sim.gate as { x: number; y: number; tx: number; ty: number; nx: number; ny: number };
        const w = sim.p.canvasW as number, h = sim.p.canvasH as number;
        const inward = (w / 2 - gt.x) * gt.nx + (h / 2 - gt.y) * gt.ny > 0 ? 1 : -1;
        const where = () => (sim.bulls as { x: number; y: number }[]).map((b) => ({ side: (b.x - w / 2) * gt.tx + (b.y - h / 2) * gt.ty, up: inward * ((b.x - w / 2) * gt.nx + (b.y - h / 2) * gt.ny) }));
        const sheep = sim.sheep as { pos: { x: number; y: number } }[];
        const sideOf = (q: { pos: { x: number; y: number } }) => (q.pos.x - w / 2) * gt.tx + (q.pos.y - h / 2) * gt.ty;
        const first = where();
        // the first: in the corner by the gate's wall, diagonally opposite the group a come by reaches second (sheep 0-9, on the other side)
        expect(first[0]!.side, `seed ${seed}`).toBeGreaterThan(100);
        expect(first[0]!.up, `seed ${seed}`).toBeLessThan(-100);
        expect(sideOf(sheep[0]!), `seed ${seed}`).toBeLessThan(-100);
        // the second: on the same side fence, half way up it
        expect(first[1]!.side, `seed ${seed}`).toBeCloseTo(first[0]!.side, 6);
        expect(Math.abs(first[1]!.up), `seed ${seed}`).toBeLessThan(1);
        if (seed > 2) continue; // (the walks are the same on every seed: no draw decides them)
        // the first sets off at once, the second after 9 seconds
        s.runTicks(8 * 60);
        const soon = where();
        expect(Math.hypot(soon[0]!.side - first[0]!.side, soon[0]!.up - first[0]!.up), `seed ${seed}`).toBeGreaterThan(100);
        expect(Math.hypot(soon[1]!.side - first[1]!.side, soon[1]!.up - first[1]!.up), `seed ${seed}`).toBe(0);
        // …and each ends his walk on the other side: the first three quarters of the way up that fence, the second in its corner by the gate's wall
        // (where each is when he is furthest over: he grazes there and then walks back)
        const there = where();
        for (let sec = 0; sec < 50; sec++) {
          s.runTicks(60);
          where().forEach((b, k) => { if (b.side < there[k]!.side) there[k] = b; });
        }
        const half = { side: first[0]!.side, up: -first[0]!.up };
        expect(there[0]!.side / half.side, `seed ${seed}`).toBeCloseTo(-1, 1);
        expect(there[0]!.up / half.up, `seed ${seed}`).toBeCloseTo(0.5, 1);
        expect(there[1]!.side / half.side, `seed ${seed}`).toBeCloseTo(-1, 1);
        expect(there[1]!.up / half.up, `seed ${seed}`).toBeCloseTo(-1, 1);
      }
    }
  });
  it('the Training Corners: half of the field, a group of ten plain ewes in each corner of the wall opposite the gate, close to the fence, no obstacle and no bull', () => {
    for (const upright of [false, true]) {
      const full = modeParams('pasture', 1, upright) as { canvasW: number; canvasH: number };
      for (const seed of [1, 2, 3, 99, 568224]) {
        const sim = new Session('tutorial3', seed, upright).sim;
        const p = sim.p as { canvasW: number; canvasH: number };
        expect((p.canvasW * p.canvasH) / (full.canvasW * full.canvasH)).toBeCloseTo(0.5, 1);
        const sheep = sim.sheep as { kind: string; group: number; pos: { x: number; y: number } }[];
        expect(sheep.map((q) => q.kind)).toEqual(Array(20).fill('ewe'));
        expect(sheep.map((q) => q.group)).toEqual([...Array(10).fill(0), ...Array(10).fill(1)]);
        const r = sim.playRect() as { x0: number; y0: number; x1: number; y1: number };
        const gate = sim.gate as { x: number; y: number; nx: number; ny: number; tx: number; ty: number };
        const mid = (g: number) => { const of = sheep.filter((q) => q.group === g); return { x: of.reduce((a, q) => a + q.pos.x, 0) / 10, y: of.reduce((a, q) => a + q.pos.y, 0) / 10 }; };
        // how far a point is from the nearest fence of each pair: the gate's wall and the one opposite, and the two beside
        const walls = (q: { x: number; y: number }) => [Math.min(q.x - r.x0, r.x1 - q.x), Math.min(q.y - r.y0, r.y1 - q.y)];
        for (const g of [0, 1]) {
          const m = mid(g);
          for (const d of walls(m)) expect(Math.abs(d - TUTORIAL3_INSET)).toBeLessThan(15); // in a corner, close to both of its fences
          expect((gate.x - m.x) * gate.nx + (gate.y - m.y) * gate.ny).toBeGreaterThan((gate.nx ? r.x1 - r.x0 : r.y1 - r.y0) - TUTORIAL3_INSET - 20); // the far wall's corner
        }
        const a = mid(0), b = mid(1);
        expect((b.x - a.x) * gate.tx + (b.y - a.y) * gate.ty).toBeGreaterThan(200); // one in each corner, in the gate's own order
        for (const q of sheep) for (const d of walls(q.pos)) expect(d).toBeGreaterThanOrEqual(0);
        expect([(sim.obstacles as unknown[]).length, (sim.bulls as unknown[]).length]).toEqual([0, 0]);
      }
    }
  });
  it('frames the field from the south, wider screens closer', () => {
    const wide = homePose(1120, 720, 45, 16 / 9);
    const narrow = homePose(1120, 720, 45, 4 / 3);
    expect(wide.target[0]).toBe(560);
    expect(wide.pos[2]).toBeGreaterThan(wide.target[2]);
    expect(narrow.pos[1]).toBeGreaterThan(wide.pos[1]);
  });

  it('rounds the herd perimeter: a closed loop at the margin from the hull', () => {
    const pts = outlinePoints([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }], 10);
    expect(pts[0]).toEqual(pts[pts.length - 1]);
    for (const p of pts) {
      const dx = Math.max(0 - p.x, 0, p.x - 100);
      const dy = Math.max(0 - p.y, 0, p.y - 100);
      expect(Math.hypot(dx, dy)).toBeCloseTo(10, 5);
    }
    expect(outlinePoints([{ x: 5, y: 5 }], 3)).toHaveLength(33);
  });
});

describe('the upright field (Reddit)', () => {
  const gate = (s: Session) => (s.sim as unknown as { gate: { side: number } }).gate;

  it('is taller than wide and keeps its size through a new mode, a new seed and a restart; the small-field games scale it', () => {
    const s = new Session('pasture', 3, true);
    expect([s.params.canvasW, s.params.canvasH]).toEqual([790, 850]);
    s.setMode('competition', 9);
    s.setSeed(12);
    s.restart();
    expect([s.params.canvasW, s.params.canvasH]).toEqual([790, 850]);
    s.setMode('golden', 4);
    expect([s.params.canvasW, s.params.canvasH]).toEqual([550, 600]);
  });

  it('puts the gate on any side, as the pasture does', () => {
    const sides = new Set<number>();
    for (let seed = 1; seed <= 40; seed++) sides.add(gate(new Session('pasture', seed, true)).side);
    expect([...sides].sort()).toEqual([0, 1, 2, 3]);
  });

  it('runs: the dog and every sheep stay finite, the same for the same seed', () => {
    for (const mode of ['pasture', 'competition'] as const) {
      const a = new Session(mode, 21, true);
      const b = new Session(mode, 21, true);
      a.issue('come_by');
      b.issue('come_by');
      a.runTicks(400);
      b.runTicks(400);
      expect(JSON.stringify(a.bodies())).toBe(JSON.stringify(b.bodies()));
      for (const body of a.bodies()) expect(Number.isFinite(body.position[0]) && Number.isFinite(body.position[2])).toBe(true);
    }
  }, 30_000);

  it('leaves the landscape game exactly as it was', () => {
    const s = new Session('pasture', 42);
    expect([s.params.canvasW, s.params.canvasH]).toEqual([1120, 720]);
  });
});

describe('the handler and dog views (owner 2026-11-27)', () => {
  it('the handler view is from across the nearest fence, twice as far from it as he is, and looks at the dog', () => {
    const fence = { x0: 56, y0: 56, x1: 1064, y1: 664 };
    const p = handlerCamPose({ x: 500, y: 634 }, { x: 400, y: 50 }, fence); // 30 inside the south fence
    expect([p.pos[0], p.pos[2]]).toEqual([500, 664 + 60]);
    expect(p.pos[1]).toBeCloseTo(152.4, 6);
    expect([p.target[0], p.target[2]]).toEqual([400, 50]);
    const w = handlerCamPose({ x: 76, y: 300 }, { x: 400, y: 50 }, fence); // 20 inside the west fence
    expect([w.pos[0], w.pos[2]]).toEqual([56 - 40, 300]);
  });

  it('the dog view is a little above and behind him and looks the way his eye points', () => {
    const dir = 0.7;
    const p = dogCamPose({ x: 300, y: 300 }, dir);
    const back = Math.hypot(p.pos[0] - 300, p.pos[2] - 300);
    expect(back).toBeCloseTo(270, 6);
    expect(p.pos[1]).toBeCloseTo(108, 6);
    expect(Math.atan2(p.target[2] - p.pos[2], p.target[0] - p.pos[0])).toBeCloseTo(dir, 6);
    expect(Math.atan2(300 - p.pos[2], 300 - p.pos[0])).toBeCloseTo(dir, 6); // behind him on that line
  });

  it('his eye points where he faces, and to the side of a left or right down', () => {
    const s = new Session('pasture', 42);
    const d = s.sim.dog;
    d.lieSide = 0;
    expect(dogEyeDir(s.sim)).toBeCloseTo(d.facing, 9);
    d.lieSide = 1;
    expect(dogEyeDir(s.sim) - d.facing).toBeCloseTo((s.sim.p.downConeOffsetDeg * Math.PI) / 180, 9);
  });
});
