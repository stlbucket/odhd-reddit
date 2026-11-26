import * as THREE from 'three';
import type { FlockSim } from '../sim';
import { convexHull } from '../sim/math';
import { decal, unitDisc, type Pt } from './course';

/**
 * Ground overlays (the 2D page's defaults-on debug draws, 3d.html): the dog's eye (ambient disc +
 * per-command cone wedge), the Take This ring (two thirds of his pressure radius, while a golden ewe is on the field), the herd perimeter line (orange while he flanks along it), the ideal
 * path, the gate's draw area and cone, crush heat and the goal marker. Each respects its
 * params.debug.* toggle; O hides them all.
 */
type DashLine = THREE.Line<THREE.BufferGeometry, THREE.LineDashedMaterial> & { setPoints(pts: Pt[], y: number): void };

/** A dashed polyline on the ground with a fixed-size buffer (no per-frame allocation). */
function dashLine(parent: THREE.Object3D, name: string, maxPts: number, color: number, opacity: number, dash: number, gap: number): DashLine {
  const geo = new THREE.BufferGeometry();
  const pos = new THREE.BufferAttribute(new Float32Array(maxPts * 3), 3);
  const dist = new THREE.BufferAttribute(new Float32Array(maxPts), 1);
  pos.setUsage(THREE.DynamicDrawUsage);
  dist.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', pos);
  geo.setAttribute('lineDistance', dist);
  const line = new THREE.Line(geo, new THREE.LineDashedMaterial({ color, transparent: true, opacity, dashSize: dash, gapSize: gap, depthWrite: false })) as DashLine;
  line.name = name;
  line.userData.kind = 'overlay';
  line.frustumCulled = false;
  line.renderOrder = 7;
  line.setPoints = (pts, y) => {
    const n = Math.min(pts.length, maxPts);
    let acc = 0;
    for (let i = 0; i < n; i++) {
      const p = pts[i]!;
      if (i) acc += Math.hypot(p.x - pts[i - 1]!.x, p.y - pts[i - 1]!.y);
      pos.setXYZ(i, p.x, y, p.y);
      dist.setX(i, acc);
    }
    pos.needsUpdate = dist.needsUpdate = true;
    geo.setDrawRange(0, n);
  };
  parent.add(line);
  return line;
}

/** The herd perimeter line: hull ⊕ disc(margin), rounded corners (the 2D drawFlockOutline). */
export function outlinePoints(hull: Pt[], m: number): Pt[] {
  const out: Pt[] = [];
  if (hull.length === 1) {
    const h = hull[0]!;
    for (let k = 0; k <= 32; k++) out.push({ x: h.x + m * Math.cos((k / 32) * Math.PI * 2), y: h.y + m * Math.sin((k / 32) * Math.PI * 2) });
    return out;
  }
  const n = hull.length;
  const normalAngle = (a: Pt, b: Pt) => Math.atan2(-(b.x - a.x), b.y - a.y);
  for (let i = 0; i < n; i++) {
    const prev = hull[(i - 1 + n) % n]!;
    const v = hull[i]!;
    const next = hull[(i + 1) % n]!;
    const a0 = normalAngle(prev, v);
    let a1 = normalAngle(v, next);
    if (a1 < a0) a1 += Math.PI * 2;
    const steps = Math.max(1, Math.ceil((a1 - a0) / 0.22));
    for (let k = 0; k <= steps; k++) {
      const a = a0 + ((a1 - a0) * k) / steps;
      out.push({ x: v.x + m * Math.cos(a), y: v.y + m * Math.sin(a) });
    }
  }
  if (out[0]) out.push(out[0]);
  return out;
}

const C_OUTLINE = new THREE.Color(0xe8eef3);
const C_TRACK = new THREE.Color(0xf0a24f);

export class Overlays {
  on = true;
  /** Draw the outlines of the groups Take These and Take Those are on offer for (the page turns it off on the arcold pad, which has neither). */
  takes = true;
  /** Draw the Take This ring round the dog (the page turns it off while a recorded game plays). */
  takeOne = true;
  readonly group = new THREE.Group();
  private readonly eyeDisc: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly eyeWedge: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly takeThisRing: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly attractOuter: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly attractInner: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly attractCone: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly crushDisc: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly goalRing: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly goalDot: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly outline: DashLine;
  /** The groups Take These (blue) and Take Those (purple) are on offer for, in the colours of their buttons and lines. */
  private readonly takeOutlines: DashLine[];
  private readonly path: DashLine;
  private wedgeKey = -1;
  private coneKey = -1;
  private outlineBuf: Pt[] = [];

  constructor(scene: THREE.Object3D) {
    this.group.name = 'overlays';
    scene.add(this.group);
    const mk = (name: string, geo: THREE.BufferGeometry, color: number, opacity: number, y: number, order: number) => {
      const m = new THREE.Mesh(geo, decal(color, opacity));
      m.name = name;
      m.userData.kind = 'overlay';
      m.position.y = y;
      m.renderOrder = order;
      this.group.add(m);
      return m;
    };
    const wedge = () => new THREE.CircleGeometry(1, 40, -0.5, 1).rotateX(-Math.PI / 2);
    this.eyeDisc = mk('eye_disc', unitDisc, 0xdc5050, 0.1, 0.62, 4);
    this.eyeWedge = mk('eye_wedge', wedge(), 0xeb5f46, 0.2, 0.7, 5);
    this.takeThisRing = mk('take_this_ring', new THREE.RingGeometry(0.955, 1, 64).rotateX(-Math.PI / 2), 0xf5c230, 0.45, 0.72, 6);
    this.attractOuter = mk('gate_draw_outer', unitDisc, 0x6eb4ff, 0.1, 0.5, 2);
    this.attractInner = mk('gate_draw_inner', unitDisc, 0x6eb4ff, 0.12, 0.54, 3);
    this.attractCone = mk('gate_cone', wedge(), 0x6eb4ff, 0.14, 0.52, 3); // POC-v13 G5
    this.crushDisc = mk('crush', unitDisc, 0xffb428, 0.2, 0.58, 3);
    this.goalRing = mk('goal_ring', new THREE.RingGeometry(14, 16, 48).rotateX(-Math.PI / 2), 0x5fbf7a, 0.9, 0.66, 6);
    this.goalDot = mk('goal_dot', unitDisc, 0x5fbf7a, 0.9, 0.66, 6);
    this.goalDot.scale.set(4, 1, 4);
    this.outline = dashLine(this.group, 'flock_outline', 1024, 0xe8eef3, 0.8, 3, 6);
    this.takeOutlines = [dashLine(this.group, 'take_these_outline', 1024, 0x6fb2ff, 1, 7, 3), dashLine(this.group, 'take_those_outline', 1024, 0xcf9bff, 1, 7, 3)];
    this.path = dashLine(this.group, 'ideal_path', 8, 0x6eaa78, 0.7, 7, 8);
  }

  update(sim: FlockSim): void {
    this.group.visible = this.on;
    if (!this.on) return;
    const p = sim.p;
    const d = sim.dog;
    const g = sim.gate;
    const dbg = p.debug;

    // the eye — per command, exactly the 2D drawEye numbers
    this.eyeDisc.visible = this.eyeWedge.visible = !!dbg.eye;
    if (dbg.eye) {
      const shoving = !!d.shove; // a shove presses with the walk-on eye, whatever the command (sim flee())
      const easy = d.command === 'easy' && !shoving;
      const lying = d.command === 'lie_down' && !shoving;
      const Rc = lying ? p.R_flee * (1 + p.lieConeExt) : d.command === 'walk_on' || shoving ? p.R_flee * (1 + p.driveConeExt) : easy ? p.R_flee * (1 + p.easyConeExt) : d.command === 'stand' ? p.R_flee * (1 + p.standConeExt) : p.R_flee;
      const Ra = lying ? p.R_flee * p.postureRange : p.R_flee;
      const half = easy ? ((p.easyConeDeg / 2) * Math.PI) / 180 : lying ? ((p.lieConeDeg / 2) * Math.PI) / 180 : Math.acos(Math.pow(0.5, 1 / Math.max(p.coneK, 0.01)));
      const mid = d.facing + ((d.lieSide || 0) * p.downConeOffsetDeg * Math.PI) / 180;
      this.eyeDisc.position.set(d.pos.x, 0.62, d.pos.y);
      this.eyeDisc.scale.set(Ra, 1, Ra);
      this.eyeDisc.material.opacity = 0.06 + 0.16 * p.ambient;
      const key = Math.round(half * 500);
      if (key !== this.wedgeKey) {
        this.eyeWedge.geometry.dispose();
        this.eyeWedge.geometry = new THREE.CircleGeometry(1, 40, -half, 2 * half).rotateX(-Math.PI / 2);
        this.wedgeKey = key;
      }
      this.eyeWedge.position.set(d.pos.x, 0.7, d.pos.y);
      this.eyeWedge.scale.set(Rc, 1, Rc);
      this.eyeWedge.rotation.y = -mid;
    }

    // Take This (owner 2026-11-21): a gold ring at two thirds of his pressure radius while a sheep with a turn game (golden ewe, lamb, black sheep, yearling) is still on the field;
    // bright while one is inside it (the pad's button is up) or he is on his way in
    const R = sim.takeThisRadius() as number;
    let golden = false, inside = false;
    for (const s of sim.sheep as { kind: string; through: boolean; down: boolean; lost: boolean; pos: Pt }[]) {
      if (!sim.turnSpec(s.kind) || s.through || s.down || s.lost) continue;
      golden = true;
      if (Math.hypot(s.pos.x - d.pos.x, s.pos.y - d.pos.y) <= R) inside = true;
    }
    this.takeThisRing.visible = this.takeOne && golden && !sim.interaction && !sim.run.finished;
    if (this.takeThisRing.visible) {
      this.takeThisRing.position.set(d.pos.x, 0.72, d.pos.y);
      this.takeThisRing.scale.set(R, 1, R);
      this.takeThisRing.material.opacity = inside || d.takeThis ? 0.9 : 0.35;
    }

    // herd perimeter line; orange while it is the dog's flank track
    const flanking = d.command === 'come_by' || d.command === 'away';
    this.outline.visible = !!dbg.flockOutline && sim.hull.length > 0;
    if (this.outline.visible) {
      this.outlineBuf = outlinePoints(sim.hull, p.perimeterMargin);
      this.outline.setPoints(this.outlineBuf, 0.9);
      this.outline.material.color.copy(flanking && dbg.dogTrack ? C_TRACK : C_OUTLINE);
    }

    // take these / take those (owner 2026-11-21): each group on offer has its own outline, blue and purple as its button
    const offers = (this.takes ? sim.takeTheseTargets() : []) as number[][];
    this.takeOutlines.forEach((line, k) => {
      const t = offers[k];
      line.visible = !!t?.length;
      if (t?.length) line.setPoints(outlinePoints(convexHull(t.map((i) => (sim.sheep[i] as { pos: Pt }).pos)) as Pt[], p.perimeterMargin * 0.7), 0.95);
    });

    // ideal path, shaded by the flock's current deviation
    const path = sim.idealPath;
    this.path.visible = !!path;
    if (path) {
      const dev = Math.min(1, sim.distToPath(sim.gcm) / p.lineNorm);
      this.path.setPoints(path, 0.8);
      this.path.material.color.setRGB((110 + 130 * dev) / 255, (170 - 110 * dev) / 255, 120 / 255, THREE.SRGBColorSpace);
    }

    // gate draw area + crush heat + goal
    this.attractOuter.visible = this.attractInner.visible = !!dbg.gateAttract && p.gateAttractR > 0;
    this.attractOuter.position.set(g.x, 0.5, g.y);
    this.attractOuter.scale.set(p.gateAttractR, 1, p.gateAttractR);
    this.attractInner.position.set(g.x, 0.54, g.y);
    this.attractInner.scale.set(p.gateAttractR / 2, 1, p.gateAttractR / 2);
    const gc = sim.gateCone;
    this.attractCone.visible = this.attractOuter.visible && !!gc && gc.len > 0;
    if (this.attractCone.visible) {
      const chalf = ((p.gateConeDeg / 2) * Math.PI) / 180;
      const ckey = Math.round(chalf * 500);
      const cR = p.gateAttractR + gc.len;
      if (ckey !== this.coneKey) {
        this.attractCone.geometry.dispose();
        this.attractCone.geometry = new THREE.CircleGeometry(1, 40, -chalf, 2 * chalf).rotateX(-Math.PI / 2);
        this.coneKey = ckey;
      }
      this.attractCone.position.set(g.x, 0.52, g.y);
      this.attractCone.scale.set(cR, 1, cR);
      this.attractCone.rotation.y = -gc.ang;
    }
    const t = p.crushThreshold > 0 ? sim.crush / p.crushThreshold : 0;
    this.crushDisc.visible = t >= 0.05;
    if (this.crushDisc.visible) {
      this.crushDisc.position.set(g.x, 0.58, g.y);
      this.crushDisc.scale.set(p.crushRadius, 1, p.crushRadius);
      this.crushDisc.material.color.setRGB(1, (180 * (1 - Math.min(t, 1))) / 255, 40 / 255, THREE.SRGBColorSpace);
      this.crushDisc.material.opacity = Math.min(0.75, 0.15 + 0.4 * Math.min(t, 1.3));
    }
    this.goalRing.position.set(p.goal.x, 0.66, p.goal.y);
    this.goalDot.position.set(p.goal.x, 0.66, p.goal.y);
  }
}
