import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { FlockSim } from '../sim';
import { ease, handlerPos, type Handler } from './actors';
import type { Rect } from './course';

/**
 * The four cameras of web/sheep/3d.html:
 *   orbit   free camera around the pasture (drag / right-drag / wheel; touch: drag / two fingers)
 *   top     straight down, north up — the 2D page's view
 *   handler over the handler's shoulder: the view a trial is actually run from
 *   dog     behind the dog, down his eye
 * and the run-start intro: play opens on the dude and his dog seen from the front, holds a second,
 * then eases out to the default orbit view over a second and a half (orbit camera only).
 */
/** How far below centre the top view draws the field, in screen pixels: space under the button row. */
const TOP_DROP_PX = 6;

export const CAMS = ['orbit', 'top', 'handler', 'dog'] as const;
export type CamMode = (typeof CAMS)[number];
export const CAM_HINTS: Record<CamMode, string> = {
  orbit: 'drag to orbit · right-drag to pan · wheel to zoom · 1 again to re-centre',
  top: 'straight down — north up, same as the 2D page',
  handler: 'from the handler’s post by the gate',
  dog: 'behind the dog, down his eye',
};
export const isCam = (v: unknown): v is CamMode => typeof v === 'string' && (CAMS as readonly string[]).includes(v);

const INTRO = { hold: 1, pan: 1.5 };
const V3 = THREE.Vector3;

/**
 * The default orbit pose: a raised view from the south (north at the top, east on the right),
 * 29° down, the near fence filling ~94 % of the view width (owner 2026-11-18). Pure, so it is tested.
 */
export function homePose(canvasW: number, canvasH: number, fovDeg: number, aspect: number): { pos: [number, number, number]; target: [number, number, number] } {
  const cx = canvasW / 2;
  const cz = canvasH / 2;
  const pitch = (29 * Math.PI) / 180;
  const tanH = Math.tan(((fovDeg / 2) * Math.PI) / 180);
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
  private readonly listeners: ((mode: CamMode) => void)[] = [];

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
    for (const fn of this.listeners) fn(mode);
  }

  next(): void {
    this.set(CAMS[(CAMS.indexOf(this.mode) + 1) % CAMS.length]!);
  }

  /** `played`: 0 while the game is paused (the intro holds). */
  update(sim: FlockSim, bounds: Rect, dt: number, played: number): void {
    const cam = this.camera;
    if (this.mode === 'orbit') {
      if (this.intro.t >= 0) this.stepIntro(played);
      else this.controls.update();
      return;
    }
    const { pos, look } = this.want;
    if (this.mode === 'top') {
      const bb = bounds;
      const tanH = Math.tan(((cam.fov / 2) * Math.PI) / 180);
      const h = Math.max((bb.y1 - bb.y0) / 2 / tanH, (bb.x1 - bb.x0) / 2 / (tanH * cam.aspect)) * 1.1; // margin clears the camera bar
      // the field sits at the LEFT of the screen (owner 2026-11-20), with the margin it has top and bottom:
      // the pad and the score (bottom right in this view) get whatever width a wide screen has to spare
      const gap = h * tanH - (bb.y1 - bb.y0) / 2;
      const cx = (bb.x0 + bb.x1) / 2 + Math.max(0, h * tanH * cam.aspect - (bb.x1 - bb.x0) / 2 - gap);
      // and a few pixels LOWER than centred, for room under the button row (owner 2026-11-20)
      const px = this.controls.domElement?.clientHeight ?? 0;
      const cz = (bb.y0 + bb.y1) / 2 - (px > 0 ? (TOP_DROP_PX * 2 * h * tanH) / px : 0);
      cam.up.set(0, 0, -1);
      cam.position.set(cx, h, cz);
      cam.lookAt(cx, 0, cz);
      return;
    }
    if (this.mode === 'handler') {
      const h = handlerPos(sim);
      const g = sim.gcm;
      const dx = g.x - h.x;
      const dy = g.y - h.y;
      const d = Math.hypot(dx, dy) || 1;
      pos.set(h.x - (dx / d) * 66, 40, h.y - (dy / d) * 66);
      look.set(h.x + dx * 0.6, 2, h.y + dy * 0.6);
    } else {
      const d = sim.dog;
      const fx = Math.cos(d.facing);
      const fy = Math.sin(d.facing);
      pos.set(d.pos.x - fx * 78, 38, d.pos.y - fy * 78);
      look.set(d.pos.x + fx * 55, 4, d.pos.y + fy * 55);
    }
    const k = this.snap ? 1 : ease(this.mode === 'dog' ? 3.5 : 2.5, dt);
    cam.position.lerp(pos, k);
    this.look.lerp(look, k);
    cam.lookAt(this.look);
    this.snap = false;
  }
}
