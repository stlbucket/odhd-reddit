import { FixedStepLoop } from '../core/loop';
import { VARIANTS } from '../game/session';
import { buildParams, FlockSim, SETTINGS } from '../game/sim';
import type { Scene } from './controls';
import { commandLabel } from './format';

/**
 * The controls popup's little animation: a real FlockSim of its own (a small field, a dozen
 * sheep, a fixed seed) on which a `Scene` is played in a loop, drawn top-down on a 2D canvas.
 * What it shows is what the command does in the game, because it IS the game's sim. The `Preview`
 * is DOM-free (tested in Node); `drawPreview` is the canvas side.
 */
const SEED = 7;
const FIELD = { w: 760, h: 500 };
const FLOCK = 12;
type V = { x: number; y: number };

export class Preview {
  sim!: FlockSim;
  /** Seconds into the scene. */
  t = 0;
  /** The command last given, as the pad would flash it. */
  caption = '';
  /** Seconds since `caption` changed. */
  captionAge = 0;
  /** Where the dog has been this loop. */
  readonly trail: V[] = [];
  private next = 0;
  private readonly loop = new FixedStepLoop({ step: 1 / 60, maxTicks: 6 });

  constructor(readonly scene: Scene) {
    this.reset();
  }

  reset(): void {
    const p = buildParams(SETTINGS) as Record<string, unknown>;
    Object.assign(p, { seed: SEED, randomSeedOnLoad: false, canvasW: FIELD.w, canvasH: FIELD.h, sheepCount: FLOCK, obstacleRandom: false, obstacleFreq: 0, driveGateMax: 0, specials: false, sideObjectiveCount: 0, bullMax: 0 });
    const sim = new FlockSim(p);
    this.sim = sim;
    const r = sim.playRect() as { x0: number; y0: number; x1: number; y1: number };
    const c = { x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 };
    const goal = sim.aim() as V;
    const al = Math.hypot(c.x - goal.x, c.y - goal.y) || 1;
    const a = { x: (c.x - goal.x) / al, y: (c.y - goal.y) / al }; // away from the pen
    const split = this.scene.flock === 'split';
    const main = split ? { x: c.x - a.x * 70, y: c.y - a.y * 70 } : c;
    const left = { x: c.x + a.x * 150 - a.y * 40, y: c.y + a.y * 150 + a.x * 40 }; // the group left behind
    const clamp = (v: V): V => ({ x: Math.max(r.x0 + 20, Math.min(r.x1 - 20, v.x)), y: Math.max(r.y0 + 20, Math.min(r.y1 - 20, v.y)) });
    (sim.sheep as { pos: V; vel: V }[]).forEach((q, j) => {
      const behind = split && j >= FLOCK - 4;
      const k = behind ? j - (FLOCK - 4) : j;
      const o = behind ? left : main;
      q.pos = clamp({ x: o.x + ((k % 4) - 1.5) * 18, y: o.y + (Math.floor(k / 4) - (behind ? 0 : 1)) * 18 });
      q.vel = { x: 0, y: 0 };
    });
    const back = split ? 40 : 150;
    if (this.scene.dog === 'behind') Object.assign(sim.dog, { pos: clamp({ x: c.x + a.x * back, y: c.y + a.y * back }), vel: { x: 0, y: 0 } });
    sim.gcm = sim.computeGCM();
    sim.computeHull();
    sim.faceFlock();
    this.t = 0;
    this.next = 0;
    this.caption = '';
    this.captionAge = 0;
    this.trail.length = 0;
    this.loop.reset();
  }

  /** Real seconds → whole sim ticks. */
  advance(elapsed: number): void {
    this.loop.advance(Math.min(elapsed, 0.1), (dt) => this.tick(dt));
  }

  tick(dt: number): void {
    const sim = this.sim;
    const steps = this.scene.steps;
    while (this.next < steps.length && steps[this.next]![0] <= this.t) {
      const [, cmd, caption] = steps[this.next++]!;
      this.give(cmd, caption);
    }
    sim.step(dt);
    this.t += dt;
    this.captionAge += dt;
    if (sim.ticks % 4 === 0) {
      this.trail.push({ x: sim.dog.pos.x, y: sim.dog.pos.y });
      if (this.trail.length > 400) this.trail.shift();
    }
    if (this.t >= this.scene.secs) this.reset();
  }

  private give(cmd: string, caption?: string): void {
    const sim = this.sim;
    this.captionAge = 0;
    if (cmd === 'heel_nip') {
      // a nip needs a sheep standing him off: turn the nearest one to face him
      let best: { stand: boolean; pos: V } | null = null;
      let bestD = Infinity;
      for (const s of sim.sheep as { stand: boolean; pos: V; through: boolean; down: boolean }[]) {
        const d = Math.hypot(s.pos.x - sim.dog.pos.x, s.pos.y - sim.dog.pos.y);
        if (!s.through && !s.down && d < bestD) {
          bestD = d;
          best = s;
        }
      }
      if (best) best.stand = true;
      sim.heelNip();
      this.caption = caption ?? 'HEEL NIP';
      return;
    }
    const [verb, opts] = VARIANTS[cmd] ?? [cmd, {}];
    this.caption = caption ?? commandLabel(sim.dog.command, verb, opts);
    sim.setCommand(verb, opts);
  }
}

/** Draw a preview on a canvas `w` × `h` CSS px (the context is already scaled for the device). */
export function drawPreview(g: CanvasRenderingContext2D, pv: Preview, w: number, h: number): void {
  const sim = pv.sim;
  const p = sim.p as { canvasW: number; canvasH: number; gateWidth: number; R_flee: number };
  const k = Math.min(w / p.canvasW, h / p.canvasH);
  const ox = (w - p.canvasW * k) / 2;
  const oy = (h - p.canvasH * k) / 2;
  const X = (x: number) => ox + x * k;
  const Y = (y: number) => oy + y * k;
  g.clearRect(0, 0, w, h);
  g.fillStyle = '#4f7a3c';
  g.fillRect(0, 0, w, h);
  const r = sim.playRect() as { x0: number; y0: number; x1: number; y1: number };
  g.fillStyle = '#6b9a52';
  g.fillRect(X(r.x0), Y(r.y0), (r.x1 - r.x0) * k, (r.y1 - r.y0) * k);
  g.strokeStyle = '#d9cfa6';
  g.lineWidth = 1.5;
  g.strokeRect(X(r.x0), Y(r.y0), (r.x1 - r.x0) * k, (r.y1 - r.y0) * k);
  // the gate: a gap in the fence, and the pen beyond it
  const gate = sim.gate as { x: number; y: number; tx: number; ty: number; nx: number; ny: number } | undefined;
  if (gate) {
    const hw = p.gateWidth / 2;
    g.strokeStyle = '#6b9a52';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(X(gate.x - gate.tx * hw), Y(gate.y - gate.ty * hw));
    g.lineTo(X(gate.x + gate.tx * hw), Y(gate.y + gate.ty * hw));
    g.stroke();
    g.strokeStyle = '#fff2a8';
    g.lineWidth = 1.5;
    g.beginPath();
    for (const s of [-1, 1]) {
      g.moveTo(X(gate.x + gate.tx * hw * s), Y(gate.y + gate.ty * hw * s));
      g.lineTo(X(gate.x + gate.tx * hw * s + gate.nx * 40), Y(gate.y + gate.ty * hw * s + gate.ny * 40));
    }
    g.stroke();
  }
  // the outline of the flock he is working
  const hull = sim.hull as V[];
  if (hull.length > 2) {
    g.setLineDash([3, 3]);
    g.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    g.lineWidth = 1;
    g.beginPath();
    hull.forEach((v, i) => (i ? g.lineTo(X(v.x), Y(v.y)) : g.moveTo(X(v.x), Y(v.y))));
    g.closePath();
    g.stroke();
    g.setLineDash([]);
  }
  // where the dog has been
  if (pv.trail.length > 1) {
    g.strokeStyle = 'rgba(20, 24, 28, 0.45)';
    g.lineWidth = 1.5;
    g.beginPath();
    pv.trail.forEach((v, i) => (i ? g.lineTo(X(v.x), Y(v.y)) : g.moveTo(X(v.x), Y(v.y))));
    g.stroke();
  }
  // the handler
  const home = sim.home as V;
  g.fillStyle = '#2f5fa8';
  g.fillRect(X(home.x) - 3, Y(home.y) - 3, 6, 6);
  // a bark's ring
  const d = sim.dog as { pos: V; facing: number; work: Set<unknown> | null; bark: { t: number } | null; command: string };
  if (d.bark) {
    g.strokeStyle = 'rgba(255, 210, 74, 0.8)';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(X(d.pos.x), Y(d.pos.y), (20 + d.bark.t * 160) * k, 0, Math.PI * 2);
    g.stroke();
  }
  // sheep
  for (const s of sim.sheep as { pos: V; through: boolean; down: boolean; panic: boolean; stand: boolean }[]) {
    if (s.through) continue;
    g.fillStyle = s.panic ? '#ffb3a8' : '#fff';
    g.beginPath();
    g.arc(X(s.pos.x), Y(s.pos.y), Math.max(2.2, 6 * k), 0, Math.PI * 2);
    g.fill();
    if (d.work?.has(s) || s.stand) {
      g.strokeStyle = s.stand ? '#ff6b5e' : '#ffd24a';
      g.lineWidth = 1.5;
      g.stroke();
    }
  }
  // the dog: his eye, then him
  const lying = d.command === 'lie_down';
  g.fillStyle = 'rgba(255, 226, 120, 0.22)';
  g.beginPath();
  g.moveTo(X(d.pos.x), Y(d.pos.y));
  g.arc(X(d.pos.x), Y(d.pos.y), p.R_flee * k * (d.command === 'stand' ? 1.5 : 0.9), d.facing - 0.5, d.facing + 0.5);
  g.closePath();
  g.fill();
  g.fillStyle = '#14181c';
  g.beginPath();
  g.arc(X(d.pos.x), Y(d.pos.y), Math.max(3, 8 * k) * (lying ? 0.75 : 1), 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(X(d.pos.x) + Math.cos(d.facing) * 2.5, Y(d.pos.y) + Math.sin(d.facing) * 2.5, 1.3, 0, Math.PI * 2);
  g.fill();
  // the command just given
  if (pv.caption) {
    const fresh = Math.max(0, 1 - pv.captionAge / 0.5);
    g.font = `800 ${Math.round(12 + fresh * 3)}px system-ui, sans-serif`;
    g.textBaseline = 'top';
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(0, 0, 0, 0.7)';
    g.strokeText(pv.caption, 7, 6);
    g.fillStyle = fresh > 0 ? '#ffe27a' : '#8df0ad';
    g.fillText(pv.caption, 7, 6);
  }
}
