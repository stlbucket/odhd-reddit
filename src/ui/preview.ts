import { FixedStepLoop } from '../core/loop';
import { VARIANTS } from '../game/session';
import { KIND_HEX, kindSize, WOOL_HEX } from '../game/sheep-kinds';
import { buildParams, FlockSim, SETTINGS } from '../game/sim';
import { assaultGuns, gunSees, LASER } from '../game/sim/assault';
import { specialsOffered, type Scene, type SpecialId } from './controls';
import { commandLabel } from './format';

/**
 * The controls popup's little animation: a real FlockSim of its own (a small field, a dozen or two
 * sheep, a fixed seed) on which a `Scene` is played in a loop, drawn top-down on a 2D canvas.
 * What it shows is what the command does in the game, because it IS the game's sim: the special
 * buttons too (take this, turn, leave it, take these, get in, leave these, the ram's nip), which are
 * pressed as the page presses them and offered by the page's own rule (controls.ts specialsOffered).
 * The one staged scene is battle stations: the assault's wolves live in one module-wide state that
 * belongs to the game being played (sim/assault.ts), so the preview has a pack of its own, the real
 * fence guns (assaultGuns) and the real way the dog runs to one. The `Preview` is DOM-free (tested in
 * Node); `drawPreview` is the canvas side.
 */
const SEED = 7;
const FIELD = { w: 760, h: 500 };
const FLOCK = 12;
/** The flock sizes of the other layouts: a main flock and a flocklet of eight; a wall of sixteen and six more. */
const FLOCKLET = { main: 14, apart: 8 };
const WALL = { wall: 16, rest: 6 };
const GAP = 18;
type V = { x: number; y: number };
type Gun = { x: number; y: number; nx: number; ny: number; aim: number };
type Sheep = { pos: V; vel: V; kind: string; stand: boolean; through: boolean; down: boolean; lost: boolean };

/** What a special step is called on the canvas. */
const SAID: Record<string, string> = {
  heel_nip: 'HEEL NIP', take_this: 'TAKE THIS', turn: 'TURN', leave_it: 'LEAVE IT', take_these: 'TAKE THESE', take_those: 'TAKE THOSE',
  get_in: 'GET IN', leave_these: 'LEAVE THESE', shedding_on: 'SHEDDING ON', shedding_off: 'SHEDDING OFF', battle_stations: 'BATTLE STATIONS',
};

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
  /** The shedding toggle: take these, take those and get in are offered (a scene that toggles it starts with it off). */
  shed = true;
  /** Battle stations: the fence guns, the pack outside the fence, the gun he is on and the last shot. */
  guns: Gun[] = [];
  wolves: V[] = [];
  battle: { gun: Gun; state: 'run' | 'shoot'; cool: number; shots: number; x: number; y: number } | null = null;
  beam: { from: V; to: V; t: number } | null = null;
  private wolvesOff = false;
  private next = 0;
  private readonly loop = new FixedStepLoop({ step: 1 / 60, maxTicks: 6 });

  constructor(readonly scene: Scene) {
    this.reset();
  }

  reset(): void {
    const scene = this.scene;
    const count = scene.flock === 'flocklet' ? FLOCKLET.main + FLOCKLET.apart : scene.flock === 'wall' ? WALL.wall + WALL.rest : FLOCK;
    const p = buildParams(SETTINGS) as Record<string, unknown>;
    Object.assign(p, { seed: SEED, randomSeedOnLoad: false, canvasW: FIELD.w, canvasH: FIELD.h, sheepCount: count, obstacleRandom: false, obstacleFreq: 0, driveGateMax: 0, specials: false, sideObjectiveCount: 0, bullMax: 0 });
    const sim = new FlockSim(p);
    this.sim = sim;
    const r = sim.playRect() as { x0: number; y0: number; x1: number; y1: number };
    const c = { x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 };
    const goal = sim.aim() as V;
    const al = Math.hypot(c.x - goal.x, c.y - goal.y) || 1;
    const a = { x: (c.x - goal.x) / al, y: (c.y - goal.y) / al }; // away from the pen
    const b = { x: -a.y, y: a.x }; // across that
    const at = (o: V, back: number, side: number): V => ({ x: o.x + a.x * back + b.x * side, y: o.y + a.y * back + b.y * side });
    const clamp = (v: V): V => ({ x: Math.max(r.x0 + 20, Math.min(r.x1 - 20, v.x)), y: Math.max(r.y0 + 20, Math.min(r.y1 - 20, v.y)) });
    const sheep = sim.sheep as Sheep[];
    /** Sheep `from`… in rows of `cols` across the pen line, centred on `o`. */
    const rows = (from: number, n: number, o: V, cols: number) => {
      const deep = Math.ceil(n / cols);
      for (let k = 0; k < n; k++) sheep[from + k]!.pos = clamp(at(o, (Math.floor(k / cols) - (deep - 1) / 2) * GAP, ((k % cols) - (cols - 1) / 2) * GAP));
    };
    let near: V | null = null; // where a dog that starts `near` stands
    if (scene.flock === 'flocklet') {
      const apart = at(c, 95, 0);
      rows(0, FLOCKLET.main, at(c, -95, 0), 5);
      rows(FLOCKLET.main, FLOCKLET.apart, apart, 4);
      near = at(apart, -50, 60); // on the main flock's side of it, where a lying dog does not move it on
    } else if (scene.flock === 'wall') {
      const wall = at(c, 30, 0);
      rows(0, WALL.wall, wall, 8);
      rows(WALL.wall, WALL.rest, at(c, -130, 0), 3);
      near = at(wall, 85, 0);
    } else {
      const split = scene.flock === 'split';
      const main = split ? { x: c.x - a.x * 70, y: c.y - a.y * 70 } : c;
      const left = { x: c.x + a.x * 150 - a.y * 40, y: c.y + a.y * 150 + a.x * 40 }; // the group left behind
      sheep.forEach((q, j) => {
        const behind = split && j >= FLOCK - 4;
        const k = behind ? j - (FLOCK - 4) : j;
        const o = behind ? left : main;
        q.pos = clamp({ x: o.x + ((k % 4) - 1.5) * GAP, y: o.y + (Math.floor(k / 4) - (behind ? 0 : 1)) * GAP });
      });
    }
    if (scene.special) { // she stands just off the flock, on the side away from the pen
      const her = at(c, 42, 0);
      sheep[0]!.kind = scene.special;
      sheep[0]!.pos = clamp(her);
      near = at(her, scene.special === 'ram' ? 62 : 72, 0);
    }
    for (const q of sheep) q.vel = { x: 0, y: 0 };
    const back = scene.flock === 'split' ? 40 : 150;
    if (scene.dog === 'behind') Object.assign(sim.dog, { pos: clamp({ x: c.x + a.x * back, y: c.y + a.y * back }), vel: { x: 0, y: 0 } });
    if (scene.dog === 'near' && near) Object.assign(sim.dog, { pos: clamp(near), vel: { x: 0, y: 0 } });
    sim.gcm = sim.computeGCM();
    sim.computeHull();
    sim.faceFlock();
    this.shed = !scene.steps.some((s) => s[1] === 'shedding_on' || s[1] === 'shedding_off');
    this.guns = [];
    this.wolves = [];
    this.battle = null;
    this.beam = null;
    this.wolvesOff = false;
    if (scene.wolves) {
      // the pack stands outside the fence on the far side from the pen, the fence guns on their posts
      this.guns = assaultGuns(sim) as Gun[];
      const g = sim.gate as { nx: number; ny: number; tx: number; ty: number };
      const out = { x: -g.nx, y: -g.ny };
      const edge = { x: c.x + (out.x * (r.x1 - r.x0)) / 2, y: c.y + (out.y * (r.y1 - r.y0)) / 2 };
      for (const k of [-1, 0, 1]) this.wolves.push({ x: edge.x + out.x * (30 + Math.abs(k) * 8) + g.tx * k * 26, y: edge.y + out.y * (30 + Math.abs(k) * 8) + g.ty * k * 26 });
    }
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
      const [, cmd, caption] = steps[this.next]!;
      if (!this.give(cmd, caption)) break; // it cannot happen yet (the marker is not on the green…): tried again next tick
      this.next++;
    }
    sim.step(dt);
    this.stepBattle(dt);
    this.t += dt;
    this.captionAge += dt;
    if (sim.ticks % 4 === 0) {
      this.trail.push({ x: sim.dog.pos.x, y: sim.dog.pos.y });
      if (this.trail.length > 400) this.trail.shift();
    }
    if (this.t >= this.scene.secs) this.reset();
  }

  /** The special buttons up beside the pad now, by the page's own rule. */
  offer(): ReturnType<typeof specialsOffered> {
    return specialsOffered(this.sim, this.shed);
  }

  /** Give a step. False: it could not happen this tick. */
  private give(cmd: string, caption?: string): boolean {
    const sim = this.sim;
    const done = this.special(cmd);
    if (done === false) return false;
    this.captionAge = 0;
    if (done) {
      this.caption = caption ?? SAID[cmd] ?? cmd.toUpperCase();
      return true;
    }
    const [verb, opts] = VARIANTS[cmd] ?? [cmd, {}];
    this.caption = caption ?? commandLabel(sim.dog.command, verb, opts);
    sim.setCommand(verb, opts);
    return true;
  }

  /** A step that is not a pad command. True: done. False: not possible yet. Undefined: it is a pad command. */
  private special(cmd: string): boolean | undefined {
    const sim = this.sim;
    const dog = sim.dog as { pos: V; take: number };
    switch (cmd) {
      case 'heel_nip': {
        // the ram's stand-off game: he turns to face the dog and holds, the bar sweeps, and the press is on the nip band
        const so = sim.standoff as { phase: string; pt: number } | null;
        if (!so) {
          const ram = (sim.sheep as Sheep[]).find((s) => s.kind === 'ram');
          if (ram) ram.stand = true;
          return false;
        }
        if (so.phase !== 'bar' || so.pt < 1 || sim.standoffZone(sim.standoffValue()) !== 'nip') return false;
        return !!sim.heelNip();
      }
      case 'take_this':
        return !!sim.takeThis();
      case 'turn': {
        // every ring of her game, each pressed with the marker on the green
        const gt = sim.goldTurn as { phase: string; pt: number } | null;
        if (!gt) return dog.take >= 0;
        if (gt.phase === 'ring' && gt.pt >= 0.6 && sim.goldTurnZone(sim.goldTurnAngle()) === 'green') {
          sim.turn();
          this.caption = 'TURN';
          this.captionAge = 0;
        }
        return dog.take >= 0;
      }
      case 'leave_it':
        return !!sim.leaveIt();
      case 'take_these':
        return this.shed && !!sim.takeThese(0);
      case 'take_those':
        return this.shed && !!sim.takeThese(1);
      case 'get_in':
        return this.shed && !!sim.getIn();
      case 'leave_these':
        return !!sim.leaveThese();
      case 'shedding_on':
      case 'shedding_off':
        this.shed = cmd === 'shedding_on';
        return true;
      case 'battle_stations': {
        // the nearest gun that bears on a wolf (assaultBattleStations)
        let best: Gun | null = null, bd = Infinity;
        for (const gun of this.guns) {
          if (!this.wolves.some((w) => gunSees(gun, w))) continue;
          const dist = Math.hypot(gun.x - dog.pos.x, gun.y - dog.pos.y);
          if (dist < bd) { bd = dist; best = gun; }
        }
        if (!best) return false;
        sim.setCommand('that_ll_do'); // his eye off the flock
        this.battle = { gun: best, state: 'run', cool: 0, shots: 0, x: dog.pos.x, y: dog.pos.y };
        return true;
      }
      default:
        return undefined;
    }
  }

  /** Battle stations: he runs to the gun and stands behind it (assault.ts stepBattle), then shoots; the third shot sends the pack off. */
  private stepBattle(dt: number): void {
    const bt = this.battle;
    if (this.beam && (this.beam.t += dt) > 0.14) this.beam = null;
    if (this.wolvesOff) {
      const g = this.sim.gate as { nx: number; ny: number };
      for (const w of this.wolves) { w.x -= g.nx * 150 * dt; w.y -= g.ny * 150 * dt; }
    }
    if (!bt) return;
    const sim = this.sim;
    const d = sim.dog as { pos: V; vel: V; facing: number; command: string };
    if (d.command !== 'that_ll_do') { this.battle = null; return; } // any other command stands him down
    const gun = bt.gun;
    const tgt = this.wolvesOff ? null : this.wolves[bt.shots % this.wolves.length] ?? null;
    if (bt.state === 'shoot' && tgt) gun.aim = Math.atan2(tgt.y - gun.y, tgt.x - gun.x);
    const ux = Math.cos(gun.aim) + gun.nx * 0.5, uy = Math.sin(gun.aim) + gun.ny * 0.5;
    const ul = Math.hypot(ux, uy) || 1;
    const dx = gun.x - (ux / ul) * LASER.stand - bt.x, dy = gun.y - (uy / ul) * LASER.stand - bt.y;
    const dist = Math.hypot(dx, dy);
    const stepLen = Math.min(dist, (sim.p as { dogVMax: number }).dogVMax * Math.min(1, 0.15 + dist / 40) * dt);
    if (dist > 1e-6) { bt.x += (dx / dist) * stepLen; bt.y += (dy / dist) * stepLen; }
    d.pos.x = bt.x; d.pos.y = bt.y; // he is carried to the gun, not to heel
    d.vel = { x: 0, y: 0 };
    if (bt.state === 'run') {
      if (dist > 1e-6) d.facing = Math.atan2(dy, dx);
      if (dist < 1.5) { bt.state = 'shoot'; bt.cool = 0.7; } // up on his hind legs, a beat to shoulder the rifle
      return;
    }
    d.facing = gun.aim;
    bt.cool -= dt;
    if (tgt && bt.cool <= 0) {
      this.beam = { from: { x: gun.x, y: gun.y }, to: { x: tgt.x, y: tgt.y }, t: 0 };
      bt.cool = LASER.cadence;
      if (++bt.shots >= 3) this.wolvesOff = true;
    }
  }
}

/** A special button on the canvas: its words, its colour (the pad's, game.css) and its lettering's. */
const CHIPS: Record<SpecialId, [string, string, string]> = {
  turn: ['turn', '#35c94f', '#06240d'], nip: ['nip', '#ee7a2f', '#fff'], pause: ['pause', '#5a6672', '#fff'], takeThis: ['take this', '#f5c230', '#2a1c00'],
  takeThese: ['take these', '#2f86ee', '#fff'], takeThose: ['take those', '#9a5fe0', '#fff'], getIn: ['get in', '#ee7a2f', '#fff'],
  leaveIt: ['leave it', '#5a6672', '#fff'], leaveThese: ['leave these', '#5a6672', '#fff'],
};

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
  // battle stations: the fence guns, the pack outside the fence, the shot
  for (const gun of pv.guns) {
    g.strokeStyle = '#1b2026';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(X(gun.x), Y(gun.y));
    g.lineTo(X(gun.x + Math.cos(gun.aim) * 12), Y(gun.y + Math.sin(gun.aim) * 12));
    g.stroke();
    g.fillStyle = pv.battle?.gun === gun ? '#ffd24a' : '#1b2026';
    g.fillRect(X(gun.x) - 2.5, Y(gun.y) - 2.5, 5, 5);
  }
  for (const w of pv.wolves) {
    g.fillStyle = '#3b3f46';
    g.beginPath();
    g.arc(X(w.x), Y(w.y), Math.max(3, 8 * k), 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#d7dce2';
    g.lineWidth = 1;
    g.stroke();
  }
  if (pv.beam) {
    g.strokeStyle = '#ff4a3a';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(X(pv.beam.from.x), Y(pv.beam.from.y));
    g.lineTo(X(pv.beam.to.x), Y(pv.beam.to.y));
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
  // what the special buttons mean, by the page's rule: the gold ring Take This and Take These reach to, the groups on offer, the weak spot
  const offer = pv.offer();
  const dogTake = sim.dog as { takeThis: unknown };
  if (offer.up.includes('takeThis') || offer.up.includes('takeThese') || dogTake.takeThis) {
    g.strokeStyle = 'rgba(245, 194, 48, 0.85)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(X(d.pos.x), Y(d.pos.y), sim.takeThisRadius() * k, 0, Math.PI * 2);
    g.stroke();
  }
  const offered = new Map<number, string>();
  offer.flk.forEach((group, j) => group.forEach((i) => offered.set(i, j ? '#cf9bff' : '#6fb2ff'))); // blue and purple, as their buttons
  if (offer.cut && offer.up.includes('getIn')) {
    const at = offer.cut.cut;
    g.strokeStyle = '#ffa25e';
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(X(at.x) - 5, Y(at.y) - 5); g.lineTo(X(at.x) + 5, Y(at.y) + 5);
    g.moveTo(X(at.x) + 5, Y(at.y) - 5); g.lineTo(X(at.x) - 5, Y(at.y) + 5);
    g.stroke();
  }
  // sheep, each in her kind's colour and size
  const params = sim.p as { yearlingSize?: number };
  (sim.sheep as { pos: V; kind: string; through: boolean; down: boolean; panic: boolean; stand: boolean }[]).forEach((s, i) => {
    if (s.through) return;
    const rad = Math.max(2.2, 6 * k) * kindSize(s.kind, params);
    g.fillStyle = s.panic ? '#ffb3a8' : `#${(KIND_HEX[s.kind] ?? WOOL_HEX).toString(16).padStart(6, '0')}`;
    g.beginPath();
    g.arc(X(s.pos.x), Y(s.pos.y), rad, 0, Math.PI * 2);
    g.fill();
    const ring = offered.get(i) ?? (s.stand ? '#ff6b5e' : d.work?.has(s) ? '#ffd24a' : s.kind !== 'ewe' ? 'rgba(0, 0, 0, 0.45)' : '');
    if (ring) {
      g.strokeStyle = ring;
      g.lineWidth = offered.has(i) ? 2 : 1.5;
      g.stroke();
    }
  });
  // a turn's ring round her: green on the side away from her group, the marker going round
  const gt = sim.goldTurn as { pos: V; r: number; green: number; phase: string } | null;
  if (gt) {
    const rr = gt.r * 0.62 * k, half = Math.PI * (sim.p as unknown as { goldTurnGreenFrac: number }).goldTurnGreenFrac;
    g.lineWidth = 3;
    g.strokeStyle = '#e5402e';
    g.beginPath();
    g.arc(X(gt.pos.x), Y(gt.pos.y), rr, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = '#35c94f';
    g.beginPath();
    g.arc(X(gt.pos.x), Y(gt.pos.y), rr, gt.green - half, gt.green + half);
    g.stroke();
    const ma = sim.goldTurnAngle() as number;
    g.fillStyle = '#fff';
    g.strokeStyle = '#14181c';
    g.lineWidth = 1;
    g.beginPath();
    g.arc(X(gt.pos.x) + Math.cos(ma) * rr, Y(gt.pos.y) + Math.sin(ma) * rr, 3.2, 0, Math.PI * 2);
    g.fill();
    g.stroke();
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
  // the ram's stand-off bar: feint, the stomp band (red), the nip band (green), and the marker
  const so = sim.standoff as { phase: string; at: number; stompAt: number } | null;
  if (so && so.phase !== 'close') {
    const bw = Math.min(150, w * 0.4), bx = w - bw - 8, by = 9, bh = 8;
    const nipAt = (sim.p as unknown as { standoffNipAt: number }).standoffNipAt;
    const v = so.phase === 'bar' ? (sim.standoffValue() as number) : so.at;
    g.fillStyle = '#5a6672';
    g.fillRect(bx, by, bw, bh);
    g.fillStyle = '#e5402e';
    g.fillRect(bx + (bw * so.stompAt) / 100, by, (bw * (nipAt - so.stompAt)) / 100, bh);
    g.fillStyle = '#35c94f';
    g.fillRect(bx + (bw * nipAt) / 100, by, (bw * (100 - nipAt)) / 100, bh);
    g.fillStyle = '#fff';
    g.fillRect(bx + (bw * v) / 100 - 1.5, by - 3, 3, bh + 6);
  }
  // the special buttons up beside the pad, in their colours; the shedding toggle where the scene is about it
  const chips: [string, string, string][] = offer.up.map((id) => CHIPS[id]);
  if (pv.scene.steps.some((s) => s[1] === 'shedding_on')) chips.unshift(pv.shed ? ['shedding: on', '#1fa64a', '#fff'] : ['shedding: off', '#232b32', '#9fb0c0']);
  g.font = '700 10px system-ui, sans-serif';
  g.textBaseline = 'middle';
  let cx = 7;
  for (const [text, bg, ink] of chips) {
    const label = text.toUpperCase(), cw = g.measureText(label).width + 12;
    g.fillStyle = bg;
    g.beginPath();
    g.roundRect(cx, h - 24, cw, 17, 8);
    g.fill();
    g.fillStyle = ink;
    g.fillText(label, cx + 6, h - 15);
    cx += cw + 5;
  }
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
