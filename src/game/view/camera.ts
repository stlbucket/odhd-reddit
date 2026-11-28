import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { FlockSim } from '../sim';
import { ease, handlerPos, type Handler } from './actors';
import type { Rect } from './course';
import { HANDLER_HEIGHT } from './models';

/**
 * The four cameras of web/sheep/3d.html:
 *   orbit   free camera around the pasture (drag / right-drag / wheel; touch: drag / two fingers)
 *   top     straight down, north up — the 2D page's view
 *   handler from high up off the field, across the fence from the handler, always looking at the dog (owner 2026-11-27)
 *   dog     from above and well behind the dog, always looking down his eye, the way its cone points (owner 2026-11-27)
 * and the run-start intro: play opens on the shepherd and his dog seen from the front, holds a second,
 * then eases out to the default orbit view over a second and a half (orbit camera only).
 * The stand-off game (owner 2026-11-21) borrows whichever camera is live: it eases in to a close side
 * view of the dog and the ram, and when the game is over eases back out, to the default orbit view
 * or to the top / handler / dog view it came from.
 */
/** How far below centre the top view draws the field, in screen pixels: space under the button row. */
const TOP_DROP_PX = 6;

export const CAMS = ['orbit', 'top', 'handler', 'dog'] as const;
export type CamMode = (typeof CAMS)[number];
export const CAM_HINTS: Record<CamMode, string> = {
  orbit: 'drag to orbit · right-drag to pan · wheel to zoom · 1 again to re-centre',
  top: 'straight down — north up, same as the 2D page',
  handler: 'from behind the handler, over the fence, watching the dog',
  dog: 'from behind the dog, down his eye',
};
export const isCam = (v: unknown): v is CamMode => typeof v === 'string' && (CAMS as readonly string[]).includes(v);

const INTRO = { hold: 1, pan: 1.5 };
/** The stand-off close-up: seconds to ease in and out, how far down it looks, how much of the view's width the pair fills. */
const DUEL = { in: 0.7, out: 0.9, pitch: (17 * Math.PI) / 180, fill: 0.62, margin: 22, min: 62, maxSep: 220 };

/** The two the stand-off close-up frames: the dog (`a`) and the ram (`b`), in sim coordinates. */
export interface Duel {
  a: { x: number; y: number };
  b: { x: number; y: number };
}
/** The golden ewe's turn (owner 2026-11-21): the close-up is from over the top of `top`, with `r` sim px of ground each way. */
export interface TopShot {
  top: { x: number; y: number };
  r: number;
}
/** The top shot: how much wider than `r` the view is, and how far off straight down it looks (from the south, so north stays up and `lookAt` is never degenerate). */
const TOP_SHOT = { margin: 1.12, tilt: (5 * Math.PI) / 180 };

/**
 * The golden ewe's close-up: from over `top`, north up, high enough that a circle of `r` round it fits the
 * view's smaller side (so the corners of that square, where the dog holds, are in shot on any screen). Pure, so it is tested.
 */
export function topShotPose(shot: TopShot, fovDeg: number, aspect: number): { pos: [number, number, number]; target: [number, number, number] } {
  const tanH = Math.tan(((fovDeg / 2) * Math.PI) / 180);
  const h = (shot.r * TOP_SHOT.margin) / (tanH * Math.min(1, Math.max(aspect, 0.3)));
  return { pos: [shot.top.x, h * Math.cos(TOP_SHOT.tilt), shot.top.y + h * Math.sin(TOP_SHOT.tilt)], target: [shot.top.x, 0, shot.top.y] };
}

/**
 * The stand-off close-up: the pair in profile from `side` (+1 / -1) of the line between them, far enough back
 * that both fit the view's width (so a portrait phone stands further off). Pure, so it is tested.
 */
export function duelPose(duel: Duel, side: number, fovDeg: number, aspect: number): { pos: [number, number, number]; target: [number, number, number] } {
  const dx = duel.b.x - duel.a.x;
  const dz = duel.b.y - duel.a.y;
  const sep = Math.hypot(dx, dz) || 1;
  const mx = (duel.a.x + duel.b.x) / 2;
  const mz = (duel.a.y + duel.b.y) / 2;
  const tanH = Math.tan(((fovDeg / 2) * Math.PI) / 180);
  const half = Math.min(sep, DUEL.maxSep) / 2 + DUEL.margin;
  const d = Math.max(DUEL.min, half / (tanH * Math.max(aspect, 0.4) * DUEL.fill));
  const nx = (-dz / sep) * side;
  const nz = (dx / sep) * side;
  const flat = d * Math.cos(DUEL.pitch);
  return { pos: [mx + nx * flat, 7 + d * Math.sin(DUEL.pitch), mz + nz * flat], target: [mx, 7, mz] };
}
type Pose = { pos: [number, number, number]; target: [number, number, number] };
/** 1 unit is 0.1 m (models.ts): three feet, and the several more both views were raised by; then both twice as high and the dog's three times as far back (owner 2026-11-27). */
const FEET_3 = 9;
const FEET_7 = 21;
/** The dog view: how far behind him and how high the camera is, and the point down his eye it looks at. */
const DOG_CAM = { back: (24 + FEET_7) * 3 * 2, up: (6 + FEET_3 + FEET_7) * 2 * 1.5, ahead: 60, lookY: 5 };

/** The handler view's height (half as high again as it was, owner 2026-11-27), and the least it takes the handler to be from the fence. */
const HANDLER_CAM = { up: (HANDLER_HEIGHT + FEET_3 + FEET_7) * 2 * 1.5, minOff: 10 };

/**
 * The handler view (owner 2026-11-27): from off the field, across the fence from the handler and twice as far from
 * it as he is, high up, looking at the dog. `fence` is the fenced pasture; the fence he is across is its nearest
 * side to him. Pure, so it is tested.
 */
export function handlerCamPose(handler: { x: number; y: number }, dog: { x: number; y: number }, fence: Rect): Pose {
  // each side: how far inside it he is, and the way out through it
  const sides: [number, number, number][] = [
    [handler.x - fence.x0, -1, 0],
    [fence.x1 - handler.x, 1, 0],
    [handler.y - fence.y0, 0, -1],
    [fence.y1 - handler.y, 0, 1],
  ];
  const [d, nx, nz] = sides.reduce((a, b) => (Math.abs(b[0]) < Math.abs(a[0]) ? b : a));
  const off = Math.max(Math.abs(d), HANDLER_CAM.minOff) * (d < 0 ? -1 : 1); // (a handler outside the fence is looked at from inside it)
  const out = d + off * 2; // from him to the fence, and twice that again beyond it
  return { pos: [handler.x + nx * out, HANDLER_CAM.up, handler.y + nz * out], target: [dog.x, 4, dog.y] };
}

/**
 * The dog view: from a few feet above and behind the dog, looking the way his eye's cone points: `eyeDir`, which is
 * his facing but for a left or right down, whose cone is swung to that side (`dogEyeDir`). Pure, so it is tested.
 */
export function dogCamPose(dog: { x: number; y: number }, eyeDir: number): Pose {
  const fx = Math.cos(eyeDir);
  const fy = Math.sin(eyeDir);
  return { pos: [dog.x - fx * DOG_CAM.back, DOG_CAM.up, dog.y - fy * DOG_CAM.back], target: [dog.x + fx * DOG_CAM.ahead, DOG_CAM.lookY, dog.y + fy * DOG_CAM.ahead] };
}

/** The way the dog's eye cone points, as the sim has it (flock.ts `eyeDir`) and the overlay draws it. */
export function dogEyeDir(sim: FlockSim): number {
  const d = sim.dog;
  return d.facing + ((d.lieSide || 0) * sim.p.downConeOffsetDeg * Math.PI) / 180;
}
const V3 = THREE.Vector3;

/**
 * The landscape page's orbit framing (owner 2026-11-23, measured off his screenshot): 31.4° down, the near fence
 * across `fill` of the view's width and `nearY` of the way from the middle of the view down to its foot; a field
 * too deep for that is stood back from until its far fence is no higher than `farY` of the way up.
 */
const HOME = { pitch: (31.4 * Math.PI) / 180, fill: 0.93, nearY: 0.74, farY: 0.62, inset: 56 };

/**
 * The default orbit pose: a raised view from the south (north at the top, east on the right). On a landscape view
 * it is the close framing above (HOME), worked out from the fenced pasture (the field less `inset`, the sim's
 * fenceInset, on every side). On an upright view it is the older, further one: 29° down, the near fence filling
 * ~94 % of the view width (owner 2026-11-18). Pure, so it is tested.
 */
export function homePose(canvasW: number, canvasH: number, fovDeg: number, aspect: number, inset = HOME.inset): { pos: [number, number, number]; target: [number, number, number] } {
  const cx = canvasW / 2;
  const cz = canvasH / 2;
  const tanH = Math.tan(((fovDeg / 2) * Math.PI) / 180);
  if (aspect >= 1) {
    const s = Math.sin(HOME.pitch);
    const c = Math.cos(HOME.pitch);
    const w = Math.max(1, canvasW - inset * 2); // the near fence
    const depth = Math.max(1, canvasH - inset * 2); // near fence to far fence
    const kn = HOME.nearY * tanH;
    const kf = HOME.farY * tanH;
    // how far down the camera's axis the near fence is: far enough for its width, and for the far fence to be in view
    const zn = Math.max(w / (2 * HOME.fill * tanH * aspect), (depth * (s - kf * c)) / (kn + kf));
    const h = zn * (s + kn * c); // the camera's height…
    const back = zn * (c - kn * s); // …and how far south of the near fence it stands
    const z = canvasH - inset + back;
    return { pos: [cx, h, z], target: [cx, 0, z - (h * c) / s] };
  }
  const pitch = (29 * Math.PI) / 180;
  const dH = canvasH * 1.147;
  const dW = (canvasW * 0.45) / (tanH * Math.max(aspect, 0.5) * 0.94) + canvasH * 0.38 * Math.cos(pitch);
  const d = Math.max(dH, dW);
  const tz = cz + canvasH * 0.04;
  return { pos: [cx, d * Math.sin(pitch), tz + d * Math.cos(pitch)], target: [cx, 0, tz] };
}

export class CameraRig {
  mode: CamMode = 'orbit';
  readonly controls: OrbitControls;
  private readonly look = new V3();
  private snap = true;
  private readonly intro = { t: -1, pos: new V3(), look: new V3() };
  private readonly want = { pos: new V3(), look: new V3() };
  /** Where the handler / dog view's camera is (eased towards `want`), apart from the stand-off close-up laid over it. */
  private readonly at = new V3();
  /** The stand-off close-up: `k` 0 (the live camera) … 1 (close in), the pose it eases to, and for the orbit camera where it came from / goes back to. */
  private readonly duel = { on: false, live: false, k: 0, side: 1, pos: new V3(), look: new V3(), fromPos: new V3(), fromLook: new V3() };
  private readonly up = new V3();
  private readonly listeners: ((mode: CamMode) => void)[] = [];
  /**
   * The upright page (Reddit): the top view fits the field to the canvas with next to no margin and centred, so the
   * pasture takes all the room there is (the buttons are outside the canvas there). false: the landscape framing.
   */
  fill = false;
  /** Pixels at the left of the canvas the top view keeps the field clear of: the landscape page's column of buttons (app.ts `topColumn`). 0: none. */
  topLeft = 0;

  constructor(
    readonly camera: THREE.PerspectiveCamera,
    dom: HTMLElement,
    private readonly field: () => { canvasW: number; canvasH: number },
  ) {
    this.controls = new OrbitControls(camera, dom);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.04;
    this.controls.minDistance = 50;
    this.controls.maxDistance = 1500;
  }

  onChange(fn: (mode: CamMode) => void): void {
    this.listeners.push(fn);
  }

  get introRunning(): boolean {
    return this.intro.t >= 0;
  }

  home(): { pos: THREE.Vector3; target: THREE.Vector3 } {
    const f = this.field();
    const h = homePose(f.canvasW, f.canvasH, this.camera.fov, this.camera.aspect);
    return { pos: new V3(...h.pos), target: new V3(...h.target) };
  }

  homeOrbit(): void {
    const h = this.home();
    this.controls.target.copy(h.target);
    this.camera.position.copy(h.pos);
  }

  startIntro(sim: FlockSim, handler: Handler): void {
    if (this.mode !== 'orbit') return;
    const h = handlerPos(sim);
    const d = sim.dog.pos;
    const yaw = Math.atan2(sim.gcm.y - h.y, sim.gcm.x - h.x);
    const mx = (h.x + d.x) / 2;
    const my = (h.y + d.y) / 2;
    handler.yaw = yaw; // he faces the flock (and so the camera) from the first frame
    this.intro.look.set(mx, 10, my);
    this.intro.pos.set(mx + Math.cos(yaw) * 70, 21, my + Math.sin(yaw) * 70);
    this.intro.t = 0;
    this.controls.enabled = false;
    Object.assign(this.duel, { on: false, live: false, k: 0 }); // a new run: any close-up is dropped
  }

  private stepIntro(dt: number): void {
    this.intro.t += dt;
    const u = Math.min(1, Math.max(0, (this.intro.t - INTRO.hold) / INTRO.pan));
    const k = u * u * (3 - 2 * u);
    const home = this.home();
    this.camera.position.lerpVectors(this.intro.pos, home.pos, k);
    this.controls.target.lerpVectors(this.intro.look, home.target, k);
    this.camera.lookAt(this.controls.target);
    if (u >= 1) {
      this.intro.t = -1;
      this.controls.enabled = true;
      this.controls.update();
    }
  }

  set(mode: CamMode): void {
    this.intro.t = -1;
    // orbit always lands on the starting view (owner 2026-11-18)
    if (mode === 'orbit') this.homeOrbit();
    this.mode = mode;
    this.snap = true;
    this.controls.enabled = mode === 'orbit';
    this.camera.up.set(0, 1, 0);
    if (mode === 'orbit') this.controls.update();
    if (this.duel.live && mode === 'orbit') {
      // switched to orbit during a stand-off close-up: it eases back to this view when the game is over
      this.duel.fromPos.copy(this.camera.position);
      this.duel.fromLook.copy(this.controls.target);
      this.controls.enabled = false;
    }
    for (const fn of this.listeners) fn(mode);
  }

  /** Straight to the mode's own view, no easing: the default orbit view, or the top / handler / dog view (owner 2026-11-21: on entering a take). Any close-up is dropped. */
  snapHome(): void {
    Object.assign(this.duel, { on: false, live: false, k: 0 });
    this.intro.t = -1;
    this.snap = true;
    this.camera.up.set(0, 1, 0);
    if (this.mode === 'orbit') {
      this.homeOrbit();
      this.controls.enabled = true;
      this.controls.update();
    }
  }

  next(): void {
    this.set(CAMS[(CAMS.indexOf(this.mode) + 1) % CAMS.length]!);
  }

  /** Where the stand-off close-up looks from, while it is on or still backing out; null otherwise. */
  get closeUp(): THREE.Vector3 | null {
    return this.duel.live ? this.duel.pos : null;
  }

  /** Ease the stand-off close-up in (a game is on) or out, and aim it at the pair. Returns the blend, 0 … 1 (smoothed). */
  private stepDuel(duel: Duel | TopShot | null, dt: number): number {
    const du = this.duel;
    const cam = this.camera;
    const want = !!duel && this.intro.t < 0;
    if (want && duel) {
      if (!du.on && !('top' in duel)) {
        // from the side of the pair the camera is already on: the shorter swing
        const mx = (duel.a.x + duel.b.x) / 2;
        const mz = (duel.a.y + duel.b.y) / 2;
        const cross = (duel.b.x - duel.a.x) * (cam.position.z - mz) - (duel.b.y - duel.a.y) * (cam.position.x - mx);
        du.side = cross >= 0 ? 1 : -1;
      }
      const p = 'top' in duel ? topShotPose(duel, cam.fov, cam.aspect) : duelPose(duel, du.side, cam.fov, cam.aspect);
      const k = du.live ? ease(4, dt) : 1; // follows the pair (the dive, the ram running off) without jumping
      du.pos.lerp(this.want.pos.set(...p.pos), k);
      du.look.lerp(this.want.look.set(...p.target), k);
    }
    if (want && !du.on) {
      du.on = true;
      if (!du.live && this.mode === 'orbit') {
        du.fromPos.copy(cam.position);
        du.fromLook.copy(this.controls.target);
      }
      du.live = true;
      if (this.mode === 'orbit') this.controls.enabled = false;
    } else if (!want && du.on) {
      du.on = false;
      if (this.mode === 'orbit') {
        // back out to the default orbit view, not to wherever the player had dragged it
        const h = this.home();
        du.fromPos.copy(h.pos);
        du.fromLook.copy(h.target);
      }
    }
    du.k = Math.min(1, Math.max(0, du.k + (du.on ? dt / DUEL.in : -dt / DUEL.out)));
    return du.k * du.k * (3 - 2 * du.k);
  }

  /** `played`: 0 while the game is paused (the intro holds). `duel`: the dog and the ram of a live stand-off game, or the top shot of a golden ewe's turn. */
  update(sim: FlockSim, bounds: Rect, dt: number, played: number, duel: Duel | TopShot | null = null): void {
    const cam = this.camera;
    const du = this.duel;
    const e = this.stepDuel(duel, dt);
    if (this.mode === 'orbit') {
      if (this.intro.t >= 0) this.stepIntro(played);
      else if (!du.live) this.controls.update();
      else {
        cam.position.lerpVectors(du.fromPos, du.pos, e);
        this.controls.target.lerpVectors(du.fromLook, du.look, e);
        cam.lookAt(this.controls.target);
        if (!du.on && du.k <= 0) {
          du.live = false;
          this.controls.enabled = true;
          this.controls.update();
        }
      }
      return;
    }
    if (!du.on && du.k <= 0) du.live = false;
    const { pos, look } = this.want;
    const up = this.up.set(0, 1, 0);
    if (this.mode === 'top') {
      const bb = bounds;
      const tanH = Math.tan(((cam.fov / 2) * Math.PI) / 180);
      const px = this.controls.domElement?.clientHeight ?? 0;
      const free = this.fill;
      const pw = this.controls.domElement?.clientWidth ?? 0;
      const wide = pw > this.topLeft * 2 ? (pw - this.topLeft) / pw : 1; // the share of the width right of the buttons' column
      const h = free
        ? Math.max((bb.y1 - bb.y0) / 2 / tanH, (bb.x1 - bb.x0) / 2 / (tanH * cam.aspect)) * 1.01
        : Math.max((bb.y1 - bb.y0) / 2 / tanH, (bb.x1 - bb.x0) / 2 / (tanH * cam.aspect * wide)) * 1.1; // margin clears the camera bar
      // the field sits at the LEFT of the screen (owner 2026-11-20), with the margin it has top and bottom:
      // the pad and the score (bottom right in this view) get whatever width a wide screen has to spare
      const gap = h * tanH - (bb.y1 - bb.y0) / 2;
      // …and clear of the column of buttons down the left edge, where there is one (owner 2026-11-23)
      const left = Math.max(gap, pw > 0 ? ((this.topLeft + 8) * 2 * h * tanH * cam.aspect) / pw : 0);
      const cx = (bb.x0 + bb.x1) / 2 + (free ? 0 : Math.max(0, h * tanH * cam.aspect - (bb.x1 - bb.x0) / 2 - left));
      // and a few pixels LOWER than centred, for room under the button row (owner 2026-11-20); not on the upright page
      const drop = free ? 0 : TOP_DROP_PX;
      const cz = (bb.y0 + bb.y1) / 2 - (px > 0 ? (drop * 2 * h * tanH) / px : 0);
      up.set(0, 0, -1);
      this.at.set(cx, h, cz);
      this.look.set(cx, 0, cz);
    } else {
      if (this.mode === 'handler') {
        const f = sim.p.fenceInset;
        const p = handlerCamPose(handlerPos(sim), sim.dog.pos, { x0: f, y0: f, x1: sim.p.canvasW - f, y1: sim.p.canvasH - f });
        pos.set(...p.pos);
        look.set(...p.target);
      } else {
        const p = dogCamPose(sim.dog.pos, dogEyeDir(sim));
        pos.set(...p.pos);
        look.set(...p.target);
      }
      const k = this.snap ? 1 : ease(this.mode === 'dog' ? 3.5 : 6, dt); // the handler view keeps close on the dog
      this.at.lerp(pos, k);
      this.look.lerp(look, k);
      this.snap = false;
    }
    // the mode's own view, with the stand-off close-up laid over it
    if (e > 0) {
      cam.position.lerpVectors(this.at, du.pos, e);
      cam.up.copy(up).lerp(pos.set(0, 1, 0), e).normalize();
      cam.lookAt(look.lerpVectors(this.look, du.look, e));
    } else {
      cam.up.copy(up);
      cam.position.copy(this.at);
      cam.lookAt(this.look);
    }
  }
}
