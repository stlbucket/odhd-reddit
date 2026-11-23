import * as THREE from 'three';
import type { Session } from './session';
import { assault } from './sim';
import { Bulls, Dog, Flock, Friends, Handler, type FlashFn, type SheepFx } from './view/actors';
import { AssaultView } from './view/assault';
import { CameraRig } from './view/camera';
import { buildWorld, Course } from './view/course';
import type { Models } from './view/models';
import { Overlays } from './view/overlays';
import { pickBall } from './view/pick';
import { TurnRing, type TurnState } from './view/turn-ring';

/**
 * The three.js side of web/sheep/3d*.html §2 RENDER, drawn with the asset library's models: lights,
 * sky, ground, hills, clouds, the course, the flock, the dog, bulls, handler, ground overlays, the
 * assault, and the four cameras. It reads the session's sim each frame and never changes it.
 * Mobile: one shadow-casting light, instanced sheep / fence / trees, baked models.
 */
/** What `View.pickSheep` returns for a click on the dog. */
export const DOG_PICK = -2;
/** The sphere a click has to land on to pick the dog: about his body (the model is drawn at 1.25). */
const DOG_BALL = { y: 7, r: 10 };

export class View {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly rig: CameraRig;
  readonly course: Course;
  readonly flock: Flock;
  readonly dog: Dog;
  readonly bulls: Bulls;
  readonly handler: Handler;
  readonly friends: Friends;
  readonly overlays: Overlays;
  /** The golden ewe's turn: the ring on the ground round her. */
  readonly turnRing: TurnRing;
  readonly assault: AssaultView;
  readonly sun: THREE.DirectionalLight;
  /** The score flash on a sheep's wool (ScoreUI plugs it in). */
  flash: FlashFn = () => null;
  /** True while a seeded replay runs (goTo, smoke): nothing may depend on the camera. */
  deterministic = false;
  private readonly hills: THREE.InstancedMesh;
  private readonly hillRay = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  private readonly sheepFx: SheepFx = {
    stunned: (s) => assault.stunned.has(s),
    killed: (s) => assault.killed.has(s),
  };
  private lastMode = '';
  private lastUpright = false;
  /** The sheep the player has picked while paused (the sim's sheep object), ringed on the ground; null for none. */
  selected: object | null = null;
  private readonly ring: THREE.Mesh;
  private readonly pickRay = new THREE.Raycaster();

  constructor(
    readonly models: Models,
    private readonly session: Session,
    dom: HTMLElement,
    aspect: number,
    coarse: boolean,
  ) {
    this.scene.name = 'World';
    this.camera = new THREE.PerspectiveCamera(45, aspect, 8, 24000);
    this.camera.name = 'MainCamera';
    const hemi = new THREE.HemisphereLight(0xe6f1ff, 0x7f9a5c, 1.5);
    hemi.name = 'SkyLight';
    this.sun = new THREE.DirectionalLight(0xfff4dc, 2.5);
    this.sun.name = 'Sun';
    this.sun.castShadow = true;
    const map = coarse ? 1024 : 2048; // mobile budget: one shadow-casting light, a small map
    this.sun.shadow.mapSize.set(map, map);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.6;
    this.scene.add(hemi, this.sun, this.sun.target);
    this.hills = buildWorld(this.scene, models).hills;

    this.course = new Course(models, this.sun);
    this.scene.add(this.course.group);
    this.flock = new Flock(models, this.scene);
    this.dog = new Dog(models, this.scene);
    this.bulls = new Bulls(models, this.scene);
    this.handler = new Handler(models, this.scene);
    this.friends = new Friends(models, this.scene);
    this.overlays = new Overlays(this.scene);
    this.turnRing = new TurnRing(this.scene);
    this.assault = new AssaultView(models, this.scene, {
      camera: this.camera,
      groundHeight: (x, y) => this.hillHeight(x, y),
      bounds: () => this.course.bounds,
      deterministic: () => this.deterministic,
    });
    this.rig = new CameraRig(this.camera, dom, () => {
      const p = this.session.params as { canvasW: number; canvasH: number };
      return { canvasW: p.canvasW, canvasH: p.canvasH };
    });
    this.rig.homeOrbit();
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd24a, transparent: true, opacity: 0.95, depthWrite: false }));
    this.ring.name = 'sheep_pick_ring';
    this.ring.userData.kind = 'overlay';
    this.ring.renderOrder = 8;
    this.ring.visible = false;
    this.scene.add(this.ring);
  }

  /**
   * The sheep under a click, as its index in the sim, `DOG_PICK` for the dog, or -1. `nx`, `ny` are the click in normalised
   * device coordinates; `slackPx` is how far outside a sheep (in CSS px of a stage `heightPx` tall) still counts.
   */
  pickSheep(nx: number, ny: number, slackPx: number, heightPx: number): number {
    // (the dog is the last ball: DOG_PICK)
    const sim = this.session.sim;
    this.pickRay.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const n = Math.min(sim.sheep.length, this.flock.cap);
    const balls = Array.from({ length: n }, (_, i) => this.flock.ball(sim, i));
    const perPx = (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2)) / Math.max(1, heightPx); // world units per px, per unit of distance
    const d = (sim.dog as { pos: { x: number; y: number } }).pos;
    balls.push({ x: d.x, y: DOG_BALL.y, z: d.y, r: DOG_BALL.r });
    const hit = pickBall(this.pickRay.ray, balls, slackPx * perPx);
    return hit === n ? DOG_PICK : hit;
  }

  /** Where a sheep is drawn, in sim px (a penned one strolls off the sim's settle line). */
  sheepAt(s: object): { x: number; y: number } {
    return this.flock.shownAt(s as Parameters<Flock['shownAt']>[0]);
  }

  /** Ground height at a sim point: 0 on the plain, the hill surface out on the ring. */
  hillHeight(x: number, y: number): number {
    if (Math.hypot(x - 560, y - 360) < 1500) return 0;
    this.hillRay.ray.origin.set(x, 4000, y);
    const hit = this.hillRay.intersectObject(this.hills, false)[0];
    return hit ? Math.max(0, hit.point.y) : 0;
  }

  /** The run-start intro (orbit camera only). */
  startIntro(): void {
    this.rig.startIntro(this.session.sim, this.handler);
  }

  /** One rendered frame: pose everything from the sim. `played` is 0 while the game is paused. */
  update(dt: number, played: number): void {
    const s = this.session;
    const sim = s.sim;
    const time = s.clock;
    if (s.mode !== this.lastMode || s.upright !== this.lastUpright) {
      // BLAST.standoff + 40: room for the mortar stations. The upright field (Reddit, a phone held upright): the pen is a road, the pasture fills the view
      this.lastUpright = s.upright;
      this.course.boundsPad = s.mode === 'assault' ? 160 + 40 : s.upright ? 48 : 30; // enough to see the gate and the start of the road on whichever side it is
      this.course.road = s.upright;
      this.rig.fill = s.upright;
      if (s.mode !== 'assault') this.assault.hide();
      this.course.gate = null; // force a rebuild
      this.lastMode = s.mode;
    }
    if (this.course.needsRebuild(sim)) {
      if (this.course.rebuild(sim)) this.rig.homeOrbit(); // field resized → re-frame the free camera
    }
    const fx = s.mode === 'assault' ? this.sheepFx : null;
    this.flock.update(sim, this.course, played, time, this.flash, fx);
    this.dog.update(sim, played, time, s.mode === 'assault' && !!assault.battle && assault.battle.state === 'shoot');
    this.bulls.update(sim, played, time);
    this.handler.update(sim, played);
    this.friends.update(sim, dt || 1 / 60);
    this.overlays.update(sim);
    if (s.mode === 'assault') this.assault.update(sim, played, time);
    for (const f of this.course.flags) f.rotation.y = (f.userData.base as number) + Math.sin(time * 2.2 + f.position.x) * 0.25;
    const picked = this.selected ? sim.sheep.indexOf(this.selected) : -1;
    const dogPicked = !!this.selected && this.selected === sim.dog;
    this.ring.visible = picked >= 0 || dogPicked;
    if (dogPicked) {
      const d = (sim.dog as { pos: { x: number; y: number } }).pos;
      this.ring.position.set(d.x, 0.6, d.y);
      this.ring.scale.setScalar(DOG_BALL.r * 1.5);
    } else if (picked >= 0) {
      const b = this.flock.ball(sim, picked);
      this.ring.position.set(b.x, 0.6, b.z);
      this.ring.scale.setScalar(b.r * 1.5);
    }
    // an interaction (a special sheep inside the dog's interaction radius; the ram's is the stand-off game): the camera closes in on the pair, and backs out when it is over
    const ram = sim.interaction ? (sim.sheep[sim.interaction.i] as { pos: { x: number; y: number } } | undefined) : undefined;
    // the golden ewe's turn is seen from over the top of her instead, with its ring round her
    const gt = sim.goldTurn as (TurnState & { r: number }) | null;
    this.turnRing.update(gt, sim.p.L as number, (sim.p as { goldTurnGreenFrac: number }).goldTurnGreenFrac, gt ? (sim.goldTurnAngle() as number) : 0);
    this.rig.update(sim, this.course.bounds, dt || 1 / 60, played, gt ? { top: gt.pos, r: gt.r } : ram ? { a: sim.dog.pos, b: ram.pos } : null);
    // …and nothing stands in the way of it: trees, rocks, hurdles and bulls on the sight lines are hidden (the fence stays up) until it has backed out
    const eye = this.rig.closeUp;
    if (eye && ram) {
      this.course.clearView(eye, sim.dog.pos, ram.pos);
      this.bulls.clearView(sim, eye, sim.dog.pos, ram.pos);
    } else if (!eye) {
      this.course.clearView(null);
      this.bulls.clearView(sim, null);
    }
  }

  /** A sim point (x, y) at `h` above the ground → CSS px in a `w`×`h` stage, or null off-view. */
  project(x: number, y: number, width: number, height: number, out = new THREE.Vector3(), up = 12): { x: number; y: number } | null {
    out.set(x, up, y).project(this.camera);
    if (out.z > 1 || out.z < -1) return null;
    return { x: (out.x * 0.5 + 0.5) * width, y: (-out.y * 0.5 + 0.5) * height };
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }
}
