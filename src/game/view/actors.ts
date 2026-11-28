import * as THREE from 'three';
import type { FlockSim } from '../sim';
import { KIND_HEX, kindSize, WOOL_HEX } from '../sheep-kinds';
import { angleDiff, SETTINGS } from '../sim';
import { CLEAR_MARGIN, segDist, type Course, type Pt } from './course';
import { vcolMaterial, type Models } from './models';
import type { Ball } from './pick';

/**
 * The flock (three instanced meshes from the Sheep model's Wool / Head / Leg parts), the dog,
 * the bulls and the handler, posed from sim state each frame as in web/sheep/3d.html §2. Render-only
 * liberties, all cosmetic (the prototype's): smoothed turning, leg / head animation, the dog's
 * body following his travel while his head holds the eye; penned sheep stroll from the sim's
 * settle line to a free spot in the paddock.
 */
const V3 = THREE.Vector3;
const AX_X = new V3(1, 0, 0);
const AX_Y = new V3(0, 1, 0);
const AX_Z = new V3(0, 0, 1);
const ONE = new V3(1, 1, 1);
const lerp = THREE.MathUtils.lerp;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
/** Framerate-independent smoothing factor. */
export const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

/** A sheep that just scored blinks in its score's colour: { r, g, b (0–255), k (blend) } or null. */
export type FlashFn = (sheep: object) => { r: number; g: number; b: number; k: number } | null;

/** What the assault adds to a sheep's look: knocked flat (stunned), charred (killed by a shell). */
export interface SheepFx {
  stunned(s: object): boolean;
  killed(s: object): boolean;
}

interface SheepRS {
  yaw: number;
  phase: number;
  amp: number;
  graze: number;
  roll: number;
  seed: number;
  slot: { x: number; y: number; face: number; gone?: boolean } | null;
  x: number;
  y: number;
}

const KIND_COL: Record<string, THREE.Color> = Object.fromEntries(Object.entries(KIND_HEX).map(([k, hex]) => [k, new THREE.Color(hex)])); // src/game/sheep-kinds.ts
const C_WOOL = new THREE.Color(WOOL_HEX);
const C_ALARM = new THREE.Color(0xdc463c);
const C_DOWN = new THREE.Color(0x7a1f1f);
const C_CHAR = new THREE.Color(0x2b2622);
const REAR_UP = 0.95; // rad — how far back a stomping ram tips
const HOP_UP = 3.2; // model units — the top of his jump
const ROAD_WALK = 60; // px/s — off down the road (course.ts `road`), a brisker walk: it is a long way
const PEN_WALK = 26; // px/s — the render-only stroll from the settle line to a paddock slot

export class Flock {
  readonly wool: THREE.InstancedMesh;
  readonly head: THREE.InstancedMesh;
  readonly legs: THREE.InstancedMesh;
  private readonly hips: THREE.Vector3[];
  private readonly hind: boolean[]; // per leg: a hind one (the model's nose is toward +x)
  private readonly hindHip = new V3(); // what a rearing ram tips back about
  private readonly rs = new WeakMap<object, SheepRS>(); // keyed by the sim's sheep object (a reseed makes new ones)
  private readonly t = {
    pos: new V3(), scale: new V3(), qYaw: new THREE.Quaternion(), qRoll: new THREE.Quaternion(), q: new THREE.Quaternion(), qT: new THREE.Quaternion(),
    mBody: new THREE.Matrix4(), mLegs: new THREE.Matrix4(), mLocal: new THREE.Matrix4(), mOut: new THREE.Matrix4(), col: new THREE.Color(), flash: new THREE.Color(),
  };
  readonly cap: number;

  constructor(models: Models, scene: THREE.Object3D) {
    const max = (SETTINGS.find((e: { key: string }) => e.key === 'sheepCount') as { max: number }).max;
    this.cap = Math.max(256, max);
    this.hips = models.sheep.hips;
    const midX = this.hips.reduce((a, h) => a + h.x, 0) / this.hips.length;
    this.hind = this.hips.map((h) => h.x < midX);
    const back = this.hips.filter((_, k) => this.hind[k]);
    this.hindHip.set(back.reduce((a, h) => a + h.x, 0) / back.length, back.reduce((a, h) => a + h.y, 0) / back.length, 0);
    this.wool = new THREE.InstancedMesh(models.sheep.wool, new THREE.MeshLambertMaterial({ color: 0xffffff, name: 'wool' }), this.cap);
    this.head = new THREE.InstancedMesh(models.sheep.head, vcolMaterial(), this.cap);
    this.legs = new THREE.InstancedMesh(models.sheep.leg, vcolMaterial(), this.cap * 4);
    const names = ['sheep_wool', 'sheep_heads', 'sheep_legs'];
    [this.wool, this.head, this.legs].forEach((im, i) => {
      im.name = names[i]!;
      im.userData.kind = 'sheep';
      im.castShadow = true;
      im.frustumCulled = false;
      im.count = 0;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(im);
    });
    this.wool.receiveShadow = true;
    this.wool.setColorAt(0, C_WOOL);
  }

  update(sim: FlockSim, course: Course, dt: number, time: number, flash: FlashFn, fx: SheepFx | null): void {
    const n = Math.min(sim.sheep.length, this.cap);
    const SC = (sim.p.L / 12) * 0.9;
    const { pos, scale, qYaw, qRoll, q, qT, mBody, mLegs, mLocal, mOut, col } = this.t;
    const so = sim.standoff as { i: number; phase: string; rear?: number; hop?: number } | null;
    for (let i = 0; i < n; i++) {
      const s = sim.sheep[i];
      const KS = SC * kindSize(s.kind, sim.p);
      scale.set(KS, KS, KS);
      let st = this.rs.get(s);
      if (!st) {
        st = { yaw: s.facing, phase: (i * 2.399) % 6.283, amp: 0, graze: 0, roll: 0, seed: (i * 0.618034) % 1, slot: null, x: 0, y: 0 };
        this.rs.set(s, st);
      }
      let x = s.pos.x;
      let y = s.pos.y;
      let speed = Math.hypot(s.vel.x, s.vel.y);
      let face = s.facing;
      if (s.defy && !s.through) face = Math.atan2(sim.dog.pos.y - y, sim.dog.pos.x - x); // standing the dog off: it turns to face him
      if (s.through) {
        if (!st.slot && speed < 0.5) {
          st.slot = course.takeSlot(s.pos as Pt);
          st.x = x;
          st.y = y;
        }
        if (st.slot) {
          const dx = st.slot.x - st.x;
          const dy = st.slot.y - st.y;
          const d = Math.hypot(dx, dy);
          if (d > 0.8) {
            const walk = st.slot.gone ? ROAD_WALK : PEN_WALK;
            const v = Math.min(walk * dt, d);
            st.x += (dx / d) * v;
            st.y += (dy / d) * v;
            speed = PEN_WALK;
            face = Math.atan2(dy, dx);
          } else {
            speed = 0;
            face = st.slot.face;
            if (st.slot.gone) scale.set(0, 0, 0); // off down the road (course.ts `road`): not drawn any more
          }
          x = st.x;
          y = st.y;
        }
      }
      st.yaw += angleDiff(face, st.yaw) * ease(10, dt);
      st.amp += (Math.min(1, speed / 18) - st.amp) * ease(8, dt);
      st.phase += speed * 0.55 * dt;
      const grazing = !s.down && speed < 4 && (s.idle || s.through) && Math.sin(time * 0.35 + st.seed * 40) > -0.35;
      st.graze += ((grazing ? 1 : 0) - st.graze) * ease(3, dt);
      const stunned = fx?.stunned(s) ?? false;
      st.roll += ((s.down ? 1 : stunned ? 0.85 : 0) - st.roll) * ease(6, dt); // assault: a stunned sheep is knocked flat too

      qYaw.setFromAxisAngle(AX_Y, -st.yaw);
      if (st.roll > 0.001) {
        qRoll.setFromAxisAngle(AX_X, ((st.roll * Math.PI) / 2) * (st.seed < 0.5 ? 1 : -1));
        q.multiplyQuaternions(qYaw, qRoll);
      } else q.copy(qYaw);
      // the stand-off game's stomp: the ram is up on his hind legs, jumps at the dog and lands on all four
      const stomping = so && so.i === i && so.phase === 'stomp';
      const th = stomping ? (so.rear ?? 0) * REAR_UP : 0;
      const lift = stomping ? Math.sin(Math.PI * (so.hop ?? 0)) * HOP_UP * KS : 0;
      pos.set(x, st.roll * 3.1 * SC + lift, y);
      mLegs.compose(pos, q, scale);
      pos.y += Math.abs(Math.sin(st.phase)) * 0.35 * st.amp * SC;
      mBody.compose(pos, q, scale);
      if (th > 0.001) { // tipped back about the hind hips, which stay where they were
        qT.setFromAxisAngle(AX_Z, th);
        pos.copy(this.hindHip).applyQuaternion(qT).negate().add(this.hindHip);
        mLocal.compose(pos, qT, ONE);
        mBody.multiply(mLocal);
        mLegs.multiply(mLocal);
      }
      this.wool.setMatrixAt(i, mBody);

      const g = st.graze;
      const pitch = lerp(0.14 - 0.12 * st.amp, -1.15, g) + Math.sin(time * 6 + st.seed * 90) * 0.06 * g;
      pos.set(lerp(4.4, 5.0, g), lerp(9.0, 5.2, g), 0);
      mLocal.compose(pos, qT.setFromAxisAngle(AX_Z, pitch), ONE);
      this.head.setMatrixAt(i, mOut.multiplyMatrices(mBody, mLocal));

      const amp = (s.trot ? 0.75 : 0.55) * st.amp;
      for (let k = 0; k < 4; k++) {
        const swing = Math.sin(st.phase + (k === 0 || k === 3 ? 0 : Math.PI)) * amp;
        // reared: the hind legs stay under him, the forelegs are held out in front
        mLocal.compose(this.hips[k]!, qT.setFromAxisAngle(AX_Z, th > 0.001 ? (this.hind[k] ? swing - th : swing + th * 0.4) : swing), ONE);
        this.legs.setMatrixAt(i * 4 + k, mOut.multiplyMatrices(mLegs, mLocal));
      }
      if (s.down) col.copy(fx?.killed(s) ? C_CHAR : C_DOWN); // assault: mortar kills are charred, crush injuries stay red
      else col.copy(KIND_COL[s.kind as string] ?? C_WOOL).lerp(C_ALARM, clamp01(s.stress) * (s.kind === 'black' ? 0.6 : 1)); // stress tint, the 2D page's read-out
      const fl = flash(s); // just scored → blink in the score's colour
      if (fl) col.lerp(this.t.flash.setRGB(fl.r / 255, fl.g / 255, fl.b / 255, THREE.SRGBColorSpace), fl.k);
      this.wool.setColorAt(i, col);
    }
    this.wool.count = this.head.count = n;
    this.legs.count = n * 4;
    for (const im of [this.wool, this.head, this.legs]) im.instanceMatrix.needsUpdate = true;
    if (this.wool.instanceColor) this.wool.instanceColor.needsUpdate = true;
  }

  /** Where a sheep is drawn, in sim px: its sim position, or for a penned one where its stroll to a paddock slot has got to. */
  shownAt(s: { pos: Pt; through?: boolean }): Pt {
    const st = this.rs.get(s);
    return s.through && st?.slot ? { x: st.x, y: st.y } : s.pos;
  }

  /** The sphere a click has to land on to pick sheep `i` (View.pickSheep): about its body, at its drawn size. */
  ball(sim: FlockSim, i: number): Ball {
    const s = sim.sheep[i];
    const KS = (sim.p.L / 12) * 0.9 * kindSize(s.kind, sim.p);
    const at = this.shownAt(s);
    return { x: at.x, y: 6 * KS, z: at.y, r: 7.5 * KS };
  }
}

/** The non-mesh children of a baked node, in the prototype builder's order. */
const groups = (o: THREE.Object3D) => o.children.filter((c) => !(c instanceof THREE.Mesh));

// ---- the dog (a collie: body follows his travel, head holds the eye) --------------------------
/**
 * The dog's breed (owner 2026-11-26: the easter eggs, src/ui/eggs.ts). There is one dog model: a corgi and a pug are
 * the collie drawn another size, on shorter legs, broader, with his black coat another colour (a pug keeps a black face).
 */
export type Breed = 'collie' | 'corgi' | 'pug';
const BREEDS: Record<Breed, { scale: number; leg: number; wide: number; coat: [number, number, number] | null; mask: boolean }> = {
  collie: { scale: 1.25, leg: 1, wide: 1, coat: null, mask: false },
  corgi: { scale: 1.15, leg: 0.45, wide: 1.1, coat: [0.86, 0.47, 0.14], mask: false },
  pug: { scale: 0.9, leg: 0.65, wide: 1.35, coat: [0.84, 0.69, 0.45], mask: true },
};

/** A copy of a geometry with its dark vertices (the black of the coat) painted `coat`, lighter where they were lighter. */
function recoat(geometry: THREE.BufferGeometry, coat: [number, number, number]): THREE.BufferGeometry {
  const g = geometry.clone();
  const c = g.getAttribute('color');
  if (!c) return g;
  for (let i = 0; i < c.count; i++) {
    const lum = 0.2126 * c.getX(i) + 0.7152 * c.getY(i) + 0.0722 * c.getZ(i);
    if (lum >= 0.2) continue; // the white of him stays white
    const k = 0.8 + lum * 2;
    c.setXYZ(i, Math.min(1, coat[0] * k), Math.min(1, coat[1] * k), Math.min(1, coat[2] * k));
  }
  c.needsUpdate = true;
  return g;
}

export class Dog {
  /** Each mesh's own geometry (the collie's), and the recoloured copies made so far, by breed. */
  private readonly coats = new Map<THREE.Mesh, Partial<Record<Breed, THREE.BufferGeometry>>>();
  private readonly legLength: number;
  /** How far the breed's shorter legs let the body down. */
  private sink = 0;
  breed: Breed = 'collie';
  readonly root: THREE.Object3D;
  readonly body: THREE.Object3D;
  readonly head: THREE.Object3D;
  readonly tail: THREE.Object3D;
  readonly legs: THREE.Object3D[];
  yaw = 0;
  headYaw = 0;
  phase = 0;
  lie = 0;
  stalk = 0;
  amp = 0;
  rear = 0;

  constructor(models: Models, scene: THREE.Object3D) {
    this.root = models.dog.clone();
    this.root.name = 'dog';
    this.root.userData.kind = 'dog';
    this.root.scale.setScalar(1.25);
    this.body = this.root.children[0]!;
    const [head, tail, ...legs] = groups(this.body);
    this.head = head!;
    this.tail = tail!;
    this.legs = legs;
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) this.coats.set(o, { collie: o.geometry as THREE.BufferGeometry });
    });
    // a leg's length, from where it hangs to the ground, in the model's own units
    this.root.updateMatrixWorld(true);
    const leg = this.legs[0];
    this.legLength = leg ? Math.max(0, leg.getWorldPosition(new THREE.Vector3()).y - new THREE.Box3().setFromObject(leg).min.y) / 1.25 : 0;
    scene.add(this.root);
  }

  setBreed(breed: Breed): void {
    if (breed === this.breed) return;
    this.breed = breed;
    const b = BREEDS[breed];
    this.root.scale.setScalar(b.scale);
    this.body.scale.z = b.wide;
    for (const leg of this.legs) leg.scale.y = b.leg;
    this.sink = this.legLength * (1 - b.leg) * b.scale;
    for (const [mesh, coats] of this.coats) {
      let masked = false;
      for (let o: THREE.Object3D | null = mesh; o && !masked; o = o.parent) masked = o === this.head;
      const coat = b.coat && !(b.mask && masked) ? b.coat : null;
      mesh.geometry = coat ? (coats[breed] ??= recoat(coats.collie!, coat)) : coats.collie!;
    }
  }

  /** `manning`: the assault's battle stations, at the gun (he rears up on his hind legs). */
  update(sim: FlockSim, dt: number, time: number, manning: boolean): void {
    const d = sim.dog;
    const speed = Math.hypot(d.vel.x, d.vel.y);
    const want = speed > 6 ? Math.atan2(d.vel.y, d.vel.x) : d.facing;
    this.yaw += angleDiff(want, this.yaw) * ease(10, dt);
    this.root.position.set(d.pos.x, -this.sink, d.pos.y);
    this.root.rotation.y = -this.yaw;
    const rel = Math.max(-1.4, Math.min(1.4, angleDiff(d.facing, this.yaw)));
    this.headYaw += (rel - this.headYaw) * ease(12, dt);
    const lying = d.command === 'lie_down' && speed < 8;
    this.lie += ((lying ? 1 : 0) - this.lie) * ease(7, dt);
    const creep = !!(sim.standoff as { crouch?: boolean } | null)?.crouch; // the stand-off game: creeping in on the ram, low to the ground
    this.stalk += ((creep ? 1.8 : d.command === 'easy' || d.command === 'stand' ? 1 : d.command === 'walk_on' || d.shove ? 0.45 : 0) - this.stalk) * ease(5, dt); // lean: the crouched, standing-in eye
    this.amp += (Math.min(1, speed / 60) - this.amp) * ease(8, dt);
    this.phase += speed * 0.32 * dt;
    // battle stations: at the gun he rears up — the body tips back about the hips, forepaws out to the rifle
    this.rear += ((manning ? 1 : 0) - this.rear) * ease(6, dt);
    const th = this.rear * 1.1;
    const HX = -2.9;
    const HY = 4.3;
    this.body.rotation.z = th;
    this.body.position.x = HX - (HX * Math.cos(th) - HY * Math.sin(th));
    this.body.position.y = -2.6 * this.lie - 0.9 * this.stalk * (1 - this.lie) + HY - (HX * Math.sin(th) + HY * Math.cos(th));
    this.head.position.y = 7.0 - 0.9 * this.stalk * (1 - this.lie);
    this.head.rotation.set(0, -this.headYaw, -0.18 * this.stalk - th * 0.85);
    this.legs.forEach((leg, k) => {
      const swing = Math.sin(this.phase + (k === 0 || k === 3 ? 0 : Math.PI)) * 0.75 * this.amp;
      leg.rotation.z = lerp(lerp(swing, k < 2 ? 1.35 : 1.2, this.lie), k < 2 ? Math.PI / 2 - th : -th, this.rear);
    });
    this.tail.rotation.z = lerp(-0.93, -1.35, Math.min(1, speed / 80));
    this.tail.rotation.x = d.atHeel ? Math.sin(time * 11) * 0.55 : 0; // a wag at heel
  }
}

// ---- POC-v17: wandering bulls (sim.bulls) — large, black, horned; moving solids the sheep go round
interface BullRig {
  root: THREE.Object3D;
  head: THREE.Object3D;
  tail: THREE.Object3D;
  legs: THREE.Object3D[];
  yaw: number;
  phase: number;
  amp: number;
  graze: number;
  /** Taken out of a stand-off close-up it stood in the way of (clearView). */
  hidden: boolean;
}

export class Bulls {
  private readonly pool: BullRig[] = [];
  constructor(
    private readonly models: Models,
    private readonly scene: THREE.Object3D,
  ) {}

  update(sim: FlockSim, dt: number, time: number): void {
    const bulls = sim.bulls || [];
    while (this.pool.length < bulls.length) {
      const root = this.models.bull.clone(); // modelled at radius 1 (nose toward +x); root.scale = the bull's disc radius
      root.name = `bull_${this.pool.length}`;
      root.userData.kind = 'bull';
      const body = root.children[0]!;
      const [head, tail, ...legs] = groups(body);
      this.pool.push({ root, head: head!, tail: tail!, legs, yaw: 0, phase: 0, amp: 0, graze: 0, hidden: false });
      this.scene.add(root);
    }
    this.pool.forEach((bm, i) => {
      const b = bulls[i];
      bm.root.visible = !!b && !bm.hidden;
      if (!b) return;
      const speed = Math.hypot(b.vx, b.vy);
      bm.yaw += angleDiff(b.heading, bm.yaw) * ease(10, dt);
      bm.root.position.set(b.x, 0, b.y);
      bm.root.rotation.y = -bm.yaw;
      bm.root.scale.setScalar(b.r);
      bm.amp += (Math.min(1, speed / 12) - bm.amp) * ease(6, dt);
      bm.graze += ((b.state === 'graze' ? 1 : 0) - bm.graze) * ease(1.5, dt);
      bm.phase += speed * 0.22 * dt;
      bm.head.rotation.z = -0.95 * bm.graze - 0.08 * bm.amp + (b.state === 'graze' ? Math.sin(time * 2.4 + i) * 0.05 : 0); // head down to graze
      bm.legs.forEach((leg, k) => {
        leg.rotation.z = Math.sin(bm.phase + (k === 0 || k === 3 ? 0 : Math.PI)) * 0.45 * bm.amp;
      });
      bm.tail.rotation.z = -0.12;
      bm.tail.rotation.x = Math.sin(time * 1.7 + i * 2.1) * 0.35; // a slow swish
    });
  }

  /**
   * The stand-off close-up: a bull between the camera (`eye`) and the dog or the ram (`a`, `b`) is hidden, and stays
   * hidden until the close-up is over (`eye` null). The trees, rocks and hurdles are Course.clearView's; the fence stays up.
   */
  clearView(sim: FlockSim, eye: { x: number; z: number } | null, a?: Pt, b?: Pt): void {
    const bulls = sim.bulls || [];
    this.pool.forEach((bm, i) => {
      const bull = bulls[i];
      if (!eye || !a || !b) bm.hidden = false;
      else if (bull && !bm.hidden) bm.hidden = Math.min(segDist(bull.x, bull.y, eye.x, eye.z, a.x, a.y), segDist(bull.x, bull.y, eye.x, eye.z, b.x, b.y)) <= bull.r + CLEAR_MARGIN;
      bm.root.visible = !!bull && !bm.hidden;
    });
  }
}

// ---- the handler, at the dog's home post by the gate -------------------------------------------
/** A pace toward the gate from the home post, so the heeling dog isn't inside him. */
export function handlerPos(sim: FlockSim): Pt {
  const o = sim.dog.owner;
  const g = sim.gate;
  const dx = g.x - o.x;
  const dy = g.y - o.y;
  const d = Math.hypot(dx, dy) || 1;
  return { x: o.x + (dx / d) * 13, y: o.y + (dy / d) * 13 };
}

export class Handler {
  readonly root: THREE.Object3D;
  yaw = 0;
  constructor(models: Models, scene: THREE.Object3D) {
    this.root = models.handler.clone();
    this.root.name = 'handler';
    this.root.userData.kind = 'handler';
    scene.add(this.root);
  }

  update(sim: FlockSim, dt: number): void {
    const h = handlerPos(sim);
    this.root.position.set(h.x, 0, h.y);
    this.yaw += angleDiff(Math.atan2(sim.gcm.y - h.y, sim.gcm.x - h.x), this.yaw) * ease(3, dt);
    this.root.rotation.y = -this.yaw;
  }
}

// ---- the gate friends: one stands at the gate across from the handler while her sheep is taken ----
/** Where a gate friend stands: the handler's place mirrored across the gate's mouth, never nearer its middle than 30 px. */
export function friendPos(sim: FlockSim): Pt {
  const h = handlerPos(sim);
  const g = sim.gate;
  const v = (h.x - g.x) * g.tx + (h.y - g.y) * g.ty; // how far along the gate line he is from its middle
  const to = -(v >= 0 ? 1 : -1) * Math.max(Math.abs(v), 30);
  return { x: h.x + (to - v) * g.tx, y: h.y + (to - v) * g.ty };
}

export class Friends {
  private readonly roots = new Map<string, { root: THREE.Group; k: number; yaw: number }>();
  /** Who was last at the gate, and how much longer she stays after her sheep is gone (s). */
  private last = '';
  private stayT = 0;
  private flock: unknown = null;

  constructor(models: Models, scene: THREE.Object3D) {
    for (const [id, model] of Object.entries(models.friends)) {
      const root = new THREE.Group(); // the model keeps its own fit-to-height scale: this one is her coming and going
      root.name = `friend_${id}`;
      root.userData.kind = 'friend';
      root.add(model.clone());
      root.visible = false;
      scene.add(root);
      this.roots.set(id, { root, k: 0, yaw: 0 });
    }
  }

  /** Keep `who` at the gate for `secs` more (she has just spoken: her sheep is penned and no longer taken). */
  stay(who: string, secs: number): void {
    this.last = who;
    this.stayT = secs;
  }

  /** Who is at the gate this frame ('' for nobody). */
  get who(): string {
    return this.shown;
  }
  private shown = '';

  update(sim: FlockSim, dt: number): void {
    if (sim.sheep !== this.flock) { this.flock = sim.sheep; this.stayT = 0; } // a new course: nobody lingers
    const now = sim.friend() as string;
    if (now) this.last = now;
    else this.stayT = Math.max(0, this.stayT - dt);
    this.shown = now || (this.stayT > 0 ? this.last : '');
    const at = friendPos(sim);
    const taken = sim.dog.take >= 0 ? (sim.sheep[sim.dog.take] as { pos: Pt } | undefined) : undefined;
    const look = taken ? taken.pos : handlerPos(sim); // her eye is on her sheep; once it is in, on the shepherd
    for (const [id, f] of this.roots) {
      const on = id === this.shown;
      f.k += ((on ? 1 : 0) - f.k) * ease(9, dt);
      f.root.visible = f.k > 0.02;
      if (!f.root.visible) continue;
      const want = Math.atan2(look.y - at.y, look.x - at.x);
      f.yaw = on && f.k < 0.1 ? want : f.yaw + angleDiff(want, f.yaw) * ease(4, dt);
      f.root.position.set(at.x, 0, at.y);
      f.root.rotation.y = -f.yaw;
      f.root.scale.setScalar(f.k);
    }
  }
}
