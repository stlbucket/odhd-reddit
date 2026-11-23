import * as THREE from 'three';
import type { FlockSim } from '../sim';
import { makePRNG, obstacleItems, smoothstep } from '../sim';
import type { Models } from './models';

/**
 * §2 RENDER of web/sheep/3d.html: the static world (sky dome, endless grass, far hills, clouds)
 * and the course, rebuilt whenever the sim lays a new one (pasture floor, paddock, fence, gate,
 * trees, obstacles, drive gates, the competition path). Fence, gate, trees, rocks and hurdles
 * are the asset library's models; the sky, hills, clouds and ground planes stay code-built, as
 * in the prototype (they are not assets). Reads the sim, never writes it.
 */
export const HORIZON = 0xcfe0ee;
/** 1 grass tile = TILE world units. */
export const TILE = 128;
export const FENCE_H = 10;

export const lam = (color: THREE.ColorRepresentation, extra: THREE.MeshLambertMaterialParameters = {}) =>
  new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });

export const decal = (color: THREE.ColorRepresentation, opacity: number) =>
  new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });

export const unitBox = new THREE.BoxGeometry(1, 1, 1);
/** Flat on the ground, radius 1. */
export const unitDisc = new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2);

const V3 = THREE.Vector3;
const AX_Y = new V3(0, 1, 0);

/** A ground-hugging plane with world-scaled UVs, so every surface shares one grass tile size. */
function groundPlane(w: number, h: number, mat: THREE.Material, y: number): THREE.Mesh {
  const g = new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2);
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / TILE, (uv.getY(i) * h) / TILE);
  const m = new THREE.Mesh(g, mat);
  m.position.y = y;
  m.receiveShadow = true;
  return m;
}

export interface Pt {
  x: number;
  y: number;
}
export interface Slot extends Pt {
  /** A sheep that reaches this slot is no longer drawn (the road: it has walked off down it). */
  gone?: boolean;
  face: number;
}
export interface Rect {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** The sky, the endless ground, the hills (returned: the assault's wolves run over them) and the clouds. */
export function buildWorld(scene: THREE.Scene, models: Models): { hills: THREE.InstancedMesh; groundMat: THREE.Material } {
  scene.fog = new THREE.Fog(HORIZON, 1600, 7500);
  scene.background = new THREE.Color(HORIZON);
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(20000, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { top: { value: new THREE.Color(0x3f7fd0) }, bottom: { value: new THREE.Color(HORIZON) } },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader:
        'uniform vec3 top; uniform vec3 bottom; varying vec3 vP; void main(){ float h = clamp(normalize(vP).y, 0.0, 1.0); gl_FragColor = vec4(mix(bottom, top, pow(h, 0.5)), 1.0);\n#include <colorspace_fragment>\n}',
    }),
  );
  sky.name = 'sky';
  sky.userData.kind = 'sky';
  sky.renderOrder = -1;
  scene.add(sky);

  const R = 12000;
  const g = new THREE.CircleGeometry(R, 48).rotateX(-Math.PI / 2);
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * 2 * R) / TILE, (uv.getY(i) * 2 * R) / TILE);
  const groundMat = new THREE.MeshLambertMaterial({ map: models.grass, color: 0xc9dcb4 }); // rough grass outside the fence
  const ground = new THREE.Mesh(g, groundMat);
  ground.name = 'ground';
  ground.userData.kind = 'ground';
  ground.receiveShadow = true;
  scene.add(ground);

  const rnd = makePRNG(7);
  const ico = new THREE.IcosahedronGeometry(1, 1);
  const hills = new THREE.InstancedMesh(ico, lam(0x6c9a5c), 18);
  hills.name = 'hills';
  hills.userData.kind = 'scenery';
  const m = new THREE.Matrix4();
  for (let i = 0; i < 18; i++) {
    const a = ((i + rnd() * 0.6) / 18) * Math.PI * 2;
    const d = 3600 + rnd() * 1800;
    const s = 900 + rnd() * 900;
    m.compose(
      new V3(560 + Math.cos(a) * d, -40, 360 + Math.sin(a) * d),
      new THREE.Quaternion().setFromAxisAngle(AX_Y, rnd() * 6),
      new V3(s, 220 + rnd() * 320, s * (0.7 + rnd() * 0.5)),
    );
    hills.setMatrixAt(i, m);
  }
  hills.frustumCulled = false;
  hills.computeBoundingSphere();
  scene.add(hills);

  // clouds sit beyond every camera's reach (orbit zoom is capped below them)
  const blobs: [number, number, number, number][] = [];
  for (let i = 0; i < 11; i++) {
    const a = rnd() * Math.PI * 2;
    const d = 3200 + rnd() * 3600;
    const y = 1500 + rnd() * 800;
    const s = 220 + rnd() * 220;
    const cx = 560 + Math.cos(a) * d;
    const cz = 360 + Math.sin(a) * d;
    for (let k = 0; k < 4; k++) blobs.push([cx + (k - 1.5) * s * 0.75, y + (rnd() - 0.5) * s * 0.2, cz + (rnd() - 0.5) * s * 0.5, s * (0.6 + rnd() * 0.5)]);
  }
  const clouds = new THREE.InstancedMesh(ico, new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true, emissive: 0x9aa7b3 }), blobs.length);
  clouds.name = 'clouds';
  clouds.userData.kind = 'scenery';
  blobs.forEach(([x, y, z, s], i) => {
    m.compose(new V3(x, y, z), new THREE.Quaternion(), new V3(s, s * 0.45, s * 0.8));
    clouds.setMatrixAt(i, m);
  });
  clouds.frustumCulled = false;
  scene.add(clouds);
  return { hills, groundMat };
}

/** Everything course-shaped, rebuilt from the sim when the course changes. */
/** A tree, a rock or a hurdle panel: its place and radius on the ground (sim px), and its instances with their own matrices. */
interface Blocker {
  x: number;
  y: number;
  r: number;
  hidden: boolean;
  parts: { mesh: THREE.InstancedMesh; i: number; m: THREE.Matrix4 }[];
}
/** How far clear of a sight line a tree's or rock's edge must be to stay in a stand-off close-up (sim px). */
export const CLEAR_MARGIN = 14;
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
/** Distance from (px, py) to the segment (ax, ay) → (bx, by). */
export function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return Math.hypot(px - ax - dx * t, py - ay - dy * t);
}

export class Course {
  readonly group = new THREE.Group();
  sig = '';
  gate: unknown = null;
  slots: Slot[] = [];
  nextSlot = 0;
  bounds: Rect = { x0: 0, x1: 1, y0: 0, y1: 1 };
  dims = '';
  readonly flags: THREE.Mesh[] = [];
  /** Extra room the top camera frames round the field (the assault's mortar stations). */
  boundsPad = 30;
  /**
   * The pen drawn as a road (the upright field, Reddit): a fenced lane from the gate that bends and runs off the
   * screen at an angle. Penned sheep walk off down it and are gone. The top camera then frames the pasture alone.
   */
  road = false;
  private readonly owned: { dispose(): void }[] = [];
  /** Every tree, rock and hurdle panel: where it stands, how wide it is, and its instances, so `clearView` can take it out of a close-up. */
  private blockers: Blocker[] = [];
  private blockersHidden = false;
  private readonly pastureMat: THREE.MeshLambertMaterial;
  private readonly penMat: THREE.MeshLambertMaterial;
  private readonly postMat: THREE.MeshLambertMaterial;
  private readonly railMat: THREE.MeshLambertMaterial;
  private readonly gatePostMat: THREE.MeshLambertMaterial;
  private readonly flagMat: THREE.MeshLambertMaterial;
  private readonly trunkMat: THREE.MeshLambertMaterial;
  private readonly white: THREE.MeshLambertMaterial;

  constructor(
    private readonly models: Models,
    private readonly sun: THREE.DirectionalLight,
  ) {
    this.group.name = 'course';
    this.pastureMat = new THREE.MeshLambertMaterial({ map: models.grass, color: 0xffffff });
    this.penMat = new THREE.MeshLambertMaterial({ map: models.straw, color: 0xffffff }); // trodden paddock floor
    this.postMat = lam(models.fence.postColor);
    this.railMat = lam(models.fence.railColor);
    this.gatePostMat = lam(models.gate.postColor);
    this.flagMat = new THREE.MeshLambertMaterial({ color: models.gate.flagColor, side: THREE.DoubleSide });
    this.trunkMat = lam(models.tree.trunkColor);
    this.white = lam(0xffffff); // crowns, rocks, hurdles: the per-instance colour is the paint
  }

  static signature(sim: FlockSim): string {
    const p = sim.p;
    // courseRev: a new wave re-lays the obstacles · done gates turn green
    return [p.canvasW, p.canvasH, p.fenceInset, p.gateWidth, sim.sheep.length, sim.courseRev, sim.driveGates.filter((d: { done: boolean }) => d.done).length].join('|');
  }

  needsRebuild(sim: FlockSim): boolean {
    return sim.gate !== this.gate || Course.signature(sim) !== this.sig;
  }

  takeSlot(from: Pt): Slot {
    const s = this.slots[this.nextSlot];
    if (s) {
      this.nextSlot++;
      return s;
    }
    return { x: from.x, y: from.y, face: 0 }; // more sheep than slots (herd grew mid-run) → stay put
  }

  private clear(): void {
    for (const o of this.owned) o.dispose();
    this.owned.length = 0;
    this.group.clear();
    this.flags.length = 0;
    this.blockers = [];
    this.blockersHidden = false;
  }

  /**
   * The stand-off close-up (owner 2026-11-21): no tree, rock or hurdle may stand between the camera and the two animals (the fence stays up).
   * `eye` is where the close-up looks from, `a` and `b` the pair (sim coordinates); anything whose footprint comes
   * near either sight line, or the pair themselves, is hidden, and stays hidden until the close-up is over
   * (`eye` null), when everything comes back.
   */
  clearView(eye: { x: number; z: number } | null, a?: { x: number; y: number }, b?: { x: number; y: number }): void {
    if (!eye || !a || !b) {
      if (!this.blockersHidden) return;
      this.blockersHidden = false;
      for (const k of this.blockers) if (k.hidden) this.showBlocker(k, true);
      return;
    }
    for (const k of this.blockers) {
      if (k.hidden) continue;
      const near = Math.min(segDist(k.x, k.y, eye.x, eye.z, a.x, a.y), segDist(k.x, k.y, eye.x, eye.z, b.x, b.y));
      if (near > k.r + CLEAR_MARGIN) continue;
      this.showBlocker(k, false);
      this.blockersHidden = true;
    }
  }

  private showBlocker(k: Blocker, on: boolean): void {
    k.hidden = !on;
    for (const part of k.parts) {
      part.mesh.setMatrixAt(part.i, on ? part.m : ZERO);
      part.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** Returns true when the field's size changed (the free camera re-frames). */
  rebuild(sim: FlockSim): boolean {
    this.clear();
    const M = this.models;
    const p = sim.p;
    const g = sim.gate;
    const half = p.gateWidth / 2;
    const r: Rect = sim.playRect();
    const cx = p.canvasW / 2;
    const cz = p.canvasH / 2;
    const add = <T extends THREE.Object3D>(o: T, name: string, kind: string): T => {
      o.name = name;
      o.userData.kind = kind;
      this.group.add(o);
      return o;
    };
    const own = <T extends { dispose(): void }>(o: T): T => {
      this.owned.push(o);
      return o;
    };
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    // gate frame → world: u runs along the wall (tx,ty), v points out of the pasture (nx,ny)
    const gw = (u: number, v: number): Pt => ({ x: g.x + g.tx * u + g.nx * v, y: g.y + g.ty * u + g.ny * v });

    // pasture floor
    const floor = groundPlane(r.x1 - r.x0, r.y1 - r.y0, this.pastureMat, 0.2);
    own(floor.geometry);
    floor.position.x = cx;
    floor.position.z = cz;
    add(floor, 'pasture_floor', 'ground');

    // paddock (the pen): sized to the herd, slots filled far-end first
    const N = sim.sheep.length;
    const SP = 14;
    const cols = Math.max(6, Math.ceil(Math.sqrt(N * 1.5)));
    const rows = Math.max(1, Math.ceil(N / cols));
    const PW = Math.max(cols * SP + 14, p.gateWidth + 60);
    const PD = 66 + rows * SP;
    const rnd = makePRNG((p.seed ^ 0x9e3779b9) >>> 0);
    this.slots = [];
    // the road: as wide as the gate and a bit, reaching RL out from the fence. It leaves the gate square on, bends
    // over its first RC, then runs straight at a seeded angle of 12° to 38° to one side or the other
    const RW = p.gateWidth + 26;
    const RL = 300;
    const RC = 80;
    const slope = Math.tan(((12 + rnd() * 26) * Math.PI) / 180) * (rnd() < 0.5 ? -1 : 1);
    const lane = (v: number, u = 0): Pt => gw(slope * (v < RC ? (v * v) / (2 * RC) : v - RC / 2) + u, v);
    for (let row = 0; this.road && row < rows; row++) {
      // every sheep walks to the far end, spread across the lane, and is gone when it gets there
      for (let c = 0; c < cols; c++) this.slots.push({ ...lane(RL - 30 - rnd() * 40, (rnd() - 0.5) * (RW - 24)), face: 0, gone: true });
    }
    for (let row = 0; !this.road && row < rows; row++) {
      const line: Slot[] = [];
      for (let c = 0; c < cols; c++) {
        const s = gw((c - (cols - 1) / 2) * SP + (rnd() - 0.5) * 5, PD - 10 - row * SP + (rnd() - 0.5) * 5);
        line.push({ ...s, face: rnd() * Math.PI * 2 });
      }
      for (let i = line.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        [line[i], line[j]] = [line[j]!, line[i]!];
      }
      this.slots.push(...line);
    }
    this.nextSlot = 0;
    const ROAD_STEPS = 14;
    if (this.road) {
      // a ribbon along the lane's centre line, trodden like the paddock floor
      const pos: number[] = [];
      const uv: number[] = [];
      const idx: number[] = [];
      for (let i = 0; i <= ROAD_STEPS; i++) {
        const v = (RL * i) / ROAD_STEPS;
        for (const u of [-RW / 2, RW / 2]) {
          const pt = lane(v, u);
          pos.push(pt.x, 0.3, pt.y);
          uv.push(u / TILE, v / TILE);
        }
        if (i < ROAD_STEPS) {
          const a = i * 2;
          idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2, a + 2, a + 1, a, a + 2, a + 3, a + 1); // both windings: the gate can be on either side
        }
      }
      const geo = own(new THREE.BufferGeometry());
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
      geo.setIndex(idx);
      const roadFloor = new THREE.Mesh(geo, this.penMat);
      roadFloor.receiveShadow = true;
      add(roadFloor, 'road_floor', 'ground');
    } else {
      const penMid = gw(0, PD / 2);
      const penFloor = groundPlane(PW, PD, this.penMat, 0.3);
      own(penFloor.geometry);
      penFloor.position.x = penMid.x;
      penFloor.position.z = penMid.y;
      penFloor.rotation.y = -Math.atan2(g.ty, g.tx);
      add(penFloor, 'pen_floor', 'ground');
    }
    // worn earth at the gate mouth — the thing to aim the flock at
    const mouth = add(new THREE.Mesh(unitDisc, own(decal(0x7a6242, 0.6))), 'gate_mouth', 'decal');
    mouth.position.set(g.x, 0.45, g.y);
    mouth.scale.set(p.gateWidth * 0.8, 1, p.gateWidth * 0.8);
    mouth.renderOrder = 1;

    // fence runs → posts + three rails each (the FencePanel model's post and rail)
    const posts: Pt[] = [];
    const rails: [Pt, Pt, number][] = [];
    const gap = M.fence.gap;
    const run = (a: Pt, b: Pt) => {
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < 1) return;
      const n = Math.max(1, Math.round(len / gap));
      const at = (i: number): Pt => ({ x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n });
      for (let i = 0; i <= n; i++) posts.push(at(i));
      for (let i = 0; i < n; i++) rails.push([at(i), at(i + 1), len / n]); // a rail per bay, as the fence panel model is laid
    };
    const sides: [Pt, Pt][] = [
      [{ x: r.x0, y: r.y0 }, { x: r.x1, y: r.y0 }],
      [{ x: r.x1, y: r.y0 }, { x: r.x1, y: r.y1 }],
      [{ x: r.x1, y: r.y1 }, { x: r.x0, y: r.y1 }],
      [{ x: r.x0, y: r.y1 }, { x: r.x0, y: r.y0 }],
    ];
    const along = (pt: Pt) => (pt.x - g.x) * g.tx + (pt.y - g.y) * g.ty;
    for (let side = 0; side < 4; side++) {
      const [a, b] = sides[side]!;
      if (side !== g.side) {
        run(a, b);
        continue;
      }
      const lo = along(a) < along(b) ? a : b;
      const hi = lo === a ? b : a;
      run(lo, gw(-half, 0));
      run(gw(half, 0), hi); // the mouth stays open
      if (this.road) {
        // a fence down each side of the lane, from the gate posts out to its end
        for (const u of [-RW / 2, RW / 2]) {
          run(gw(Math.sign(u) * half, 0), lane(0, u));
          for (let i = 0; i < ROAD_STEPS; i++) run(lane((RL * i) / ROAD_STEPS, u), lane((RL * (i + 1)) / ROAD_STEPS, u));
        }
        continue;
      }
      run(gw(-PW / 2, 0), gw(-PW / 2, PD));
      run(gw(-PW / 2, PD), gw(PW / 2, PD));
      run(gw(PW / 2, PD), gw(PW / 2, 0));
      if (-PW / 2 < along(lo)) run(gw(-PW / 2, 0), lo);
      if (PW / 2 > along(hi)) run(hi, gw(PW / 2, 0));
    }
    const postMesh = add(own(new THREE.InstancedMesh(M.fence.post, this.postMat, posts.length)), 'fence_posts', 'fence');
    posts.forEach((pt, i) => postMesh.setMatrixAt(i, m.makeTranslation(pt.x, 0, pt.y))); // the fence stays up in a stand-off close-up (owner 2026-11-21): no blocker
    const railMesh = add(own(new THREE.InstancedMesh(M.fence.rail, this.railMat, rails.length * 3)), 'fence_rails', 'fence');
    rails.forEach(([a, b, len], i) => {
      q.setFromAxisAngle(AX_Y, -Math.atan2(b.y - a.y, b.x - a.x));
      for (let k = 0; k < 3; k++) {
        m.compose(new V3((a.x + b.x) / 2, 3 + k * 3, (a.y + b.y) / 2), q, new V3(len, 1.1, 0.7));
        railMesh.setMatrixAt(i * 3 + k, m);
      }
    });
    for (const im of [postMesh, railMesh]) {
      im.castShadow = im.receiveShadow = true;
      im.frustumCulled = false;
    }

    // the pen gate (PenGate model): tall pale flagged posts, the leaf swung back along the
    // outside of the fence. Its local frame is the gate's own: x along the fence, z out of the pasture.
    const gate = add(new THREE.Group(), 'pen_gate', 'gate');
    gate.matrixAutoUpdate = false;
    gate.matrix.makeBasis(new V3(g.tx, 0, g.ty), new V3(0, 1, 0), new V3(g.nx, 0, g.ny)).setPosition(g.x, 0, g.y);
    for (const u of [-half, half]) {
      const gp = new THREE.Mesh(M.gate.post, this.gatePostMat);
      gp.name = u < 0 ? 'gate_post_l' : 'gate_post_r';
      gp.position.set(u, 0, 0);
      gp.castShadow = true;
      const flag = new THREE.Mesh(M.gate.flag, this.flagMat);
      flag.name = u < 0 ? 'gate_flag_l' : 'gate_flag_r';
      flag.position.set(u, 19.5, 0);
      flag.userData.base = u < 0 ? Math.PI : 0;
      gate.add(gp, flag);
      this.flags.push(flag);
    }
    const leaf = M.gate.leaf.clone();
    leaf.name = 'gate_leaf';
    leaf.position.set(-half, 0, 2.5);
    leaf.rotation.y = -Math.atan2(0.259, -0.966); // 15° off the fence line, outside
    leaf.scale.x = (p.gateWidth - 3) / M.gate.leafWidth;
    gate.add(leaf);

    // trees: seeded scatter outside the fence, thinning toward it so the view stays open; plus the
    // obstacle stands inside the pasture (owner 2026-11-14), all one trunk + one crown instance set
    type Tree = { x: number; y: number; trunk: [number, number]; crownY: number; crown: [number, number]; tone: number; hsl: [number, number, number] };
    const trees: Tree[] = [];
    const trnd = makePRNG(4242);
    const inPaddock = (x: number, y: number) => {
      const u = along({ x, y });
      const v = (x - g.x) * g.nx + (y - g.y) * g.ny;
      return Math.abs(u) < PW / 2 + 45 && v > -10 && v < PD + 45;
    };
    for (let i = 0; i < 900 && trees.length < 150; i++) {
      const x = cx + (trnd() - 0.5) * (p.canvasW + 3200);
      const y = cz + (trnd() - 0.5) * (p.canvasH + 3200);
      const size = 16 + trnd() * 16;
      const tone = trnd();
      const keep = trnd();
      const d = Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.y0 - y, 0, y - r.y1));
      if (d < 110 || inPaddock(x, y)) continue;
      if (keep > 0.08 + 0.92 * smoothstep(110, 700, d)) continue;
      const k = size / 22;
      trees.push({ x, y, trunk: [k, k], crownY: 20 * k + size * 0.75, crown: [size, size * 1.2], tone, hsl: [0.27 + tone * 0.08, 0.42, 0.26 + tone * 0.1] });
    }
    const rocks: { x: number; y: number; r: number; tone: number }[] = [];
    for (const o of sim.obstacles) {
      for (const it of obstacleItems(o) as { x: number; y: number; r: number; tone: number }[]) {
        if (o.kind === 'rocks') {
          rocks.push(it);
          continue;
        }
        const size = it.r * 1.15;
        const k = ((0.8 + it.tone * 0.5) * size) / 14;
        trees.push({ x: it.x, y: it.y, trunk: [k * 0.7, k], crownY: 18 * k + size * 0.7, crown: [size, size * 1.25], tone: it.tone, hsl: [0.27 + it.tone * 0.08, 0.45, 0.24 + it.tone * 0.1] });
      }
    }
    const col = new THREE.Color();
    if (trees.length) {
      const trunks = add(own(new THREE.InstancedMesh(M.tree.trunk, this.trunkMat, trees.length)), 'tree_trunks', 'tree');
      const crowns = add(own(new THREE.InstancedMesh(M.tree.crown, this.white, trees.length)), 'tree_crowns', 'tree');
      trees.forEach((t, i) => {
        m.compose(new V3(t.x, 0, t.y), q.identity(), new V3(t.trunk[0], t.trunk[1], t.trunk[0]));
        trunks.setMatrixAt(i, m);
        m.compose(new V3(t.x, t.crownY, t.y), q.setFromAxisAngle(AX_Y, t.tone * 6), new V3(t.crown[0], t.crown[1], t.crown[0]));
        crowns.setMatrixAt(i, m);
        this.blockers.push({ x: t.x, y: t.y, r: t.crown[0], hidden: false, parts: [{ mesh: trunks, i, m: new THREE.Matrix4().compose(new V3(t.x, 0, t.y), new THREE.Quaternion(), new V3(t.trunk[0], t.trunk[1], t.trunk[0])) }, { mesh: crowns, i, m: m.clone() }] });
        crowns.setColorAt(i, col.setHSL(t.hsl[0], t.hsl[1], t.hsl[2]));
      });
      for (const im of [trunks, crowns]) {
        im.castShadow = true;
        im.receiveShadow = true;
        im.frustumCulled = false;
      }
    }
    if (rocks.length) {
      const oRocks = add(own(new THREE.InstancedMesh(M.rock, this.white, rocks.length)), 'rocks', 'rock');
      rocks.forEach((t, i) => {
        const h = t.r * (0.55 + t.tone * 0.35);
        m.compose(new V3(t.x, h * 0.35, t.y), q.setFromEuler(new THREE.Euler(t.tone * 0.5 - 0.25, t.tone * 6, 0.2 - t.tone * 0.4)), new V3(t.r, h, t.r));
        oRocks.setMatrixAt(i, m);
        this.blockers.push({ x: t.x, y: t.y, r: t.r, hidden: false, parts: [{ mesh: oRocks, i, m: m.clone() }] });
        oRocks.setColorAt(i, col.setHSL(0.09, 0.06, 0.42 + t.tone * 0.16));
      });
      oRocks.castShadow = true;
      oRocks.receiveShadow = true;
      oRocks.frustumCulled = false;
    }

    // drive gates (POC-v14 FO1–FO3): two Hurdle panels per gate, a post at each end; a gate the
    // whole working flock has been through turns green; on a competition course the next one is amber
    if (sim.driveGates.length) {
      type Panel = [Pt, Pt, number];
      const panels: Panel[] = [];
      const nextGate = sim.nextGate();
      for (const d of sim.driveGates) {
        const st = d.done ? 1 : d === nextGate ? 2 : 0;
        panels.push([d.a0, d.e0, st], [d.a1, d.e1, st]);
      }
      const bars = add(own(new THREE.InstancedMesh(M.hurdle.bar, this.white, panels.length * 3)), 'hurdle_bars', 'hurdle');
      const ends = add(own(new THREE.InstancedMesh(M.hurdle.bar, this.white, panels.length * 2)), 'hurdle_posts', 'hurdle');
      panels.forEach(([a, b, done], i) => {
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        q.setFromAxisAngle(AX_Y, -Math.atan2(b.y - a.y, b.x - a.x));
        const parts: Blocker['parts'] = [];
        this.blockers.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, r: len / 2, hidden: false, parts });
        for (let k = 0; k < 3; k++) {
          m.compose(new V3((a.x + b.x) / 2, 3.5 + k * 4, (a.y + b.y) / 2), q, new V3(len, 1.5, 1.2));
          bars.setMatrixAt(i * 3 + k, m);
          parts.push({ mesh: bars, i: i * 3 + k, m: m.clone() });
          bars.setColorAt(i * 3 + k, col.set(done === 1 ? 0x6fcf8c : done === 2 ? 0xffc93c : 0xd9b877));
        }
        [a, b].forEach((pt, k) => {
          m.compose(new V3(pt.x, k ? 7 : 9.5, pt.y), q, new V3(2.4, k ? 14 : 19, 2.4)); // the gap post (a) stands taller
          ends.setMatrixAt(i * 2 + k, m);
          parts.push({ mesh: ends, i: i * 2 + k, m: m.clone() });
          ends.setColorAt(i * 2 + k, col.set(done === 1 ? 0xeafaef : done === 2 ? (k ? 0xc98a1e : 0xfff1b8) : k ? 0x8a6f48 : 0xf6ecd2));
        });
      });
      for (const im of [bars, ends]) {
        im.castShadow = true;
        im.receiveShadow = true;
        im.frustumCulled = false;
      }
    }

    // competition course (owner 2026-11-18): the required path dashed on the grass, a number over
    // every gate (amber = the one to take next, green = cleared), and a bar across the pen while it is shut
    if (sim.compPath) {
      const path: Pt[] = sim.idealPath;
      const dash = 14;
      const gapLen = 12;
      const segs: [number, number, number][] = [];
      for (let i = 0; i + 2 < path.length; i++) {
        const a = path[i]!;
        const b = path[i + 1]!;
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        const ang = Math.atan2(b.y - a.y, b.x - a.x);
        for (let u = dash; u + dash < len; u += dash + gapLen) segs.push([a.x + ((b.x - a.x) * (u + dash / 2)) / len, a.y + ((b.y - a.y) * (u + dash / 2)) / len, ang]);
      }
      const dashes = add(own(new THREE.InstancedMesh(unitBox, own(decal(0xf4efdc, 0.5)), segs.length)), 'comp_path', 'decal');
      segs.forEach(([x, y, ang], i) => {
        q.setFromAxisAngle(AX_Y, -ang);
        m.compose(new V3(x, 0.5, y), q, new V3(dash, 0.3, 2.2));
        dashes.setMatrixAt(i, m);
      });
      dashes.frustumCulled = false;
      dashes.renderOrder = 1;
      const nextGate = sim.nextGate();
      for (const d of sim.driveGates) {
        const c = document.createElement('canvas');
        c.width = c.height = 128;
        const x = c.getContext('2d');
        if (!x) continue;
        x.beginPath();
        x.arc(64, 64, 56, 0, Math.PI * 2);
        x.fillStyle = d.done ? '#2f8f55' : d === nextGate ? '#ffc93c' : 'rgba(20, 26, 31, 0.82)';
        x.fill();
        x.lineWidth = 8;
        x.strokeStyle = d.done ? '#eafaef' : d === nextGate ? '#5a3d00' : '#d9b877';
        x.stroke();
        x.fillStyle = d.done ? '#eafaef' : d === nextGate ? '#3a2600' : '#f6ecd2';
        x.font = 'bold 76px system-ui, sans-serif';
        x.textAlign = 'center';
        x.textBaseline = 'middle';
        x.fillText(d.done ? '✓' : String(d.order), 64, 70);
        const tex = own(new THREE.CanvasTexture(c));
        tex.colorSpace = THREE.SRGBColorSpace;
        const sp = add(new THREE.Sprite(own(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }))), `gate_number_${d.order}`, 'label');
        const sz = d === nextGate ? 34 : 26;
        sp.position.set(d.x, 38, d.y);
        sp.scale.set(sz, sz, 1);
        sp.renderOrder = 5;
      }
      if (!sim.penOpen()) {
        const barMat = own(lam(0xb5473a));
        q.setFromAxisAngle(AX_Y, -Math.atan2(g.ty, g.tx));
        for (const h of [5, 11]) {
          const bar = add(new THREE.Mesh(unitBox, barMat), `pen_bar_${h}`, 'gate');
          bar.position.set(g.x, h, g.y);
          bar.quaternion.copy(q);
          bar.scale.set(p.gateWidth, 1.8, 1.6);
          bar.castShadow = true;
        }
      }
    }

    // sun + shadow box follow the field
    const R = Math.hypot(p.canvasW, p.canvasH) / 2 + 260;
    this.sun.position.set(cx - 650, 1000, cz + 520);
    this.sun.target.position.set(cx, 0, cz);
    Object.assign(this.sun.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 200, far: 2600 });
    this.sun.shadow.camera.updateProjectionMatrix();

    // what the top camera frames: the fenced pasture plus the whole paddock
    const pad = this.boundsPad;
    const bx = [r.x0 - pad, r.x1 + pad];
    const by = [r.y0 - pad, r.y1 + pad];
    for (const c of this.road ? [] : [gw(-PW / 2, PD + 12), gw(PW / 2, PD + 12)]) {
      bx.push(c.x);
      by.push(c.y);
    }
    this.bounds = { x0: Math.min(...bx), x1: Math.max(...bx), y0: Math.min(...by), y1: Math.max(...by) };
    const dims = `${p.canvasW}x${p.canvasH}`;
    const resized = !!this.dims && this.dims !== dims;
    this.dims = dims;
    this.gate = g;
    this.sig = Course.signature(sim);
    return resized;
  }
}
