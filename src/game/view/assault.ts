import * as THREE from 'three';
import type { FlockSim } from '../sim';
import { angleDiff, ASSAULT, ASSAULT_ENV, assault, assaultReset, BLAST, smoothstep, teamAt } from '../sim';
import { ease } from './actors';
import { decal, FENCE_H, lam, unitBox, unitDisc } from './course';
import type { Models } from './models';

/**
 * §A ASSAULT (VIEW) of web/sheep/3d-assault.html: the wolves (Wolf model), mortars (Mortar),
 * shells in flight (MortarShell), the fence guns (LaserGun, instanced), blasts, laser bolts,
 * scorch marks and the stars over stunned sheep (Star). The assault's physics is sim/assault.ts;
 * this only draws it, plugged in through ASSAULT_ENV.
 */
const V3 = THREE.Vector3;
const AX_X = new V3(1, 0, 0);
const AX_Y = new V3(0, 1, 0);
const ONE = new V3(1, 1, 1);
const lerp = THREE.MathUtils.lerp;
const GUN_Y = FENCE_H + 1; // the top of a fence post
const STAR_CAP = 64 * 3;
const SCORCH_CAP = 40;

interface WolfRig {
  root: THREE.Object3D;
  pivot: THREE.Object3D;
  head: THREE.Object3D;
  tail: THREE.Object3D;
  legs: THREE.Object3D[];
  yaw: number | null;
  up: number;
  phase: number;
  fall: number;
}
interface TeamView {
  root: THREE.Group;
  wolves: WolfRig[];
  mortar: { root: THREE.Object3D; tube: THREE.Object3D };
  px: number | null;
  py: number;
  drop: number;
  kick: number;
}
interface Fx {
  root: THREE.Object3D;
  t: number;
  dur: number;
  update(u: number): void;
}
interface Team {
  st: { x: number; y: number };
  inx: number;
  iny: number;
  tx: number;
  ty: number;
  flip: number;
  state: string;
  runLen: number;
  prog: number;
  speed: number;
  timer: number;
  built: boolean;
  back: number;
  wolves: { alive: boolean; x: number; y: number }[];
}
interface Shell {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  t: number;
}
interface Gun {
  x: number;
  y: number;
  nx: number;
  ny: number;
  aim: number;
}

const groups = (o: THREE.Object3D) => o.children.filter((c) => !(c instanceof THREE.Mesh));

export class AssaultView {
  readonly group = new THREE.Group();
  private readonly teams = new Map<Team, TeamView>();
  private readonly shells = new Map<Shell, { mesh: THREE.Mesh; ring: THREE.Mesh }>();
  private readonly fx: Fx[] = [];
  /** Scorch marks: one instanced decal, the oldest overwritten after SCORCH_CAP (the prototype kept 40 meshes). */
  private readonly scorch: THREE.InstancedMesh;
  private scorchNext = 0;
  private guns: { gun: Gun; yaw: number }[] = [];
  private readonly gunPins: THREE.InstancedMesh;
  private readonly gunBodies: THREE.InstancedMesh;
  private readonly gunGlow: THREE.InstancedMesh;
  private readonly stars: THREE.InstancedMesh;
  private readonly shellMat = lam(0x2f3438);
  private readonly ringGeo = new THREE.RingGeometry(0.88, 1, 48).rotateX(-Math.PI / 2);
  private readonly ico1 = new THREE.IcosahedronGeometry(1, 1);
  private readonly ico0 = new THREE.IcosahedronGeometry(1, 0);
  private readonly tmp = { pos: new V3(), m: new THREE.Matrix4(), m2: new THREE.Matrix4(), q: new THREE.Quaternion() };
  note = '';
  noteUntil = 0;
  /** One line (or three) for the drawer's status box. */
  status = '';
  private time = 0;

  constructor(
    private readonly models: Models,
    scene: THREE.Object3D,
    private readonly env: { camera: THREE.Camera; groundHeight(x: number, y: number): number; bounds(): unknown; deterministic(): boolean },
  ) {
    this.group.name = 'assault';
    scene.add(this.group);
    const mk = (geo: THREE.BufferGeometry, mat: THREE.Material, name: string) => {
      const im = new THREE.InstancedMesh(geo, mat, 16);
      im.name = name;
      im.userData.kind = 'gun';
      im.count = 0;
      im.frustumCulled = false;
      im.castShadow = true;
      this.group.add(im);
      return im;
    };
    this.gunPins = mk(models.gun.pin, new THREE.MeshLambertMaterial({ vertexColors: true }), 'gun_pins');
    this.gunBodies = mk(models.gun.body, new THREE.MeshLambertMaterial({ vertexColors: true }), 'gun_bodies');
    this.gunGlow = mk(models.gun.glow, new THREE.MeshBasicMaterial({ vertexColors: true }), 'gun_glow');
    this.gunGlow.castShadow = false;
    this.stars = new THREE.InstancedMesh(models.star, new THREE.MeshBasicMaterial({ color: 0xffe14d }), STAR_CAP);
    this.stars.name = 'stun_stars';
    this.stars.userData.kind = 'fx';
    this.stars.frustumCulled = false;
    this.stars.count = 0;
    this.stars.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.stars);
    this.scorch = new THREE.InstancedMesh(unitDisc, decal(0x2a2118, 0.55), SCORCH_CAP);
    this.scorch.name = 'scorch';
    this.scorch.userData.kind = 'fx';
    this.scorch.frustumCulled = false;
    this.scorch.count = 0;
    this.scorch.renderOrder = 2;
    this.group.add(this.scorch);
    this.wire();
  }

  /** The lib says what happened; the view keeps its meshes in step. */
  private wire(): void {
    const dir = new V3();
    // teams come over the hills in the camera's background (the top view has none). A seeded
    // replay (goTo, smoke) uses the default view's direction (north) so it doesn't depend on the camera.
    ASSAULT_ENV.viewAngle = () => {
      if (this.env.deterministic()) return -Math.PI / 2;
      this.env.camera.getWorldDirection(dir);
      return Math.hypot(dir.x, dir.z) > 0.2 ? Math.atan2(dir.z, dir.x) : null;
    };
    ASSAULT_ENV.groundHeight = (x: number, y: number) => this.env.groundHeight(x, y);
    ASSAULT_ENV.bounds = () => this.env.bounds();
    ASSAULT_ENV.onReset = () => this.reset();
    ASSAULT_ENV.onTeamAdded = (T: Team) => {
      const root = new THREE.Group();
      root.name = 'wolf_team';
      root.userData.kind = 'wolf';
      const wolves = [this.buildWolf(), this.buildWolf()];
      const mortar = this.buildMortar();
      mortar.root.position.set(T.st.x, 0, T.st.y);
      mortar.root.rotation.y = -Math.atan2(T.iny, T.inx);
      mortar.root.visible = false;
      root.add(wolves[0]!.root, wolves[1]!.root, mortar.root);
      this.group.add(root);
      this.teams.set(T, { root, wolves, mortar, px: null, py: 0, drop: 0, kick: 0 });
    };
    ASSAULT_ENV.onTeamRemoved = (T: Team) => {
      const tv = this.teams.get(T);
      if (tv) {
        this.group.remove(tv.root);
        this.teams.delete(T);
      }
    };
    ASSAULT_ENV.onFire = (T: Team, sh: Shell) => {
      const mesh = new THREE.Mesh(this.models.shell, this.shellMat);
      mesh.name = 'mortar_shell';
      mesh.castShadow = true;
      const ring = new THREE.Mesh(this.ringGeo, decal(0xff3b2f, 0.8));
      ring.name = 'shell_warning';
      ring.position.set(sh.x1, 0.74, sh.y1);
      ring.renderOrder = 8;
      this.group.add(mesh, ring);
      this.shells.set(sh, { mesh, ring });
      const tv = this.teams.get(T);
      if (tv) tv.drop = tv.kick = 1;
      this.puff(T.st.x + T.inx * 6, 17, T.st.y + T.iny * 6);
    };
    ASSAULT_ENV.onLand = (sh: Shell) => {
      const sv = this.shells.get(sh);
      if (sv) {
        this.group.remove(sv.mesh);
        this.free(sv.ring);
        this.shells.delete(sh);
      }
    };
    ASSAULT_ENV.onBlast = (x: number, y: number) => this.blast(x, y);
    ASSAULT_ENV.onLaser = (gun: Gun, shot: { x: number; y: number; dh: number; result: string; T: Team }) => {
      const up = shot.T.state === 'setup' || shot.T.state === 'fire' || (shot.T.state === 'dead' && shot.T.built); // was he standing at the tube?
      const hit = shot.result !== 'near' && shot.result !== 'miss';
      const h = hit ? Math.max(1, (up ? 15 : 9) + shot.dh * (up ? 1 : 0.6)) : 0.6; // a miss ploughs into the ground beside him
      this.beam(gun, shot.x, h, shot.y, shot.result);
    };
  }

  private free(o: THREE.Object3D): void {
    this.group.remove(o);
    o.traverse((c) => {
      if (c instanceof THREE.Mesh && !Array.isArray(c.material)) (c.material as THREE.Material).dispose();
    });
  }

  /** A fresh, wolf-free run: drop everything, mount the fence guns. */
  reset(): void {
    for (const tv of this.teams.values()) this.group.remove(tv.root);
    for (const sv of this.shells.values()) {
      this.group.remove(sv.mesh);
      this.free(sv.ring);
    }
    for (const f of this.fx) this.free(f.root);
    this.teams.clear();
    this.shells.clear();
    this.fx.length = 0;
    this.scorch.count = 0;
    this.scorchNext = 0;
    this.guns = (assault.guns as Gun[]).map((gun) => ({ gun, yaw: gun.aim }));
  }

  /** Leaving assault mode: nothing of it stays on screen. */
  hide(): void {
    this.reset();
    this.guns = [];
    this.gunPins.count = this.gunBodies.count = this.gunGlow.count = 0;
    this.stars.count = 0;
    this.status = '';
  }

  private buildWolf(): WolfRig {
    const root = this.models.wolf.clone();
    root.scale.setScalar(1.45);
    const [pivot, tail, ...backLegs] = groups(root);
    const body = pivot!.children[0]!;
    const [head, ...frontLegs] = groups(body);
    // mobile draw-call budget: the thin legs cast no shadow (the body, head and tail still do)
    for (const leg of [...frontLegs, ...backLegs]) leg.traverse((o) => (o.castShadow = false));
    return { root, pivot: pivot!, head: head!, tail: tail!, legs: [...frontLegs, ...backLegs], yaw: null, up: 0, phase: 0, fall: 0 };
  }

  private buildMortar(): { root: THREE.Object3D; tube: THREE.Object3D } {
    const root = this.models.mortar.clone();
    return { root, tube: groups(root)[0]! };
  }

  /** Run on all fours (up 0) or stand at the tube (up 1); `dip` bends the wolf toward the ground. */
  private poseWolf(w: WolfRig, x: number, y: number, yaw: number, speed: number, up: number, dip: number, dt: number, h = 0): void {
    if (w.yaw === null) w.yaw = yaw;
    w.yaw += angleDiff(yaw, w.yaw) * ease(10, dt);
    w.up += (up - w.up) * ease(5, dt);
    w.phase += speed * 0.3 * dt;
    w.root.position.set(x, h, y);
    w.root.rotation.y = -w.yaw;
    const amp = Math.min(1, speed / 60) * 0.8;
    const rear = Math.max(0, w.up * 1.1 - dip * 0.55);
    w.pivot.rotation.z = rear;
    w.head.rotation.z = -rear * 0.8;
    w.legs.forEach((leg, k) => {
      const swing = Math.sin(w.phase + (k === 0 || k === 3 ? 0 : Math.PI)) * amp;
      leg.rotation.z = k < 2 ? lerp(swing, 0.5 - rear, w.up) : swing * (1 - w.up);
    });
    w.tail.rotation.z = lerp(-1.15, -0.5, w.up);
  }

  // ---- effects (render-rate, cosmetic) ----------------------------------------------------------
  private fxMesh(geo: THREE.BufferGeometry, mat: THREE.Material, root: THREE.Object3D): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
    const m = new THREE.Mesh(geo, mat as THREE.MeshBasicMaterial);
    root.add(m);
    return m;
  }

  private blast(x: number, y: number): void {
    const root = new THREE.Group();
    root.name = 'blast';
    root.position.set(x, 0, y);
    const fire = this.fxMesh(this.ico1, new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, depthWrite: false }), root);
    const smoke = this.fxMesh(this.ico1, new THREE.MeshLambertMaterial({ color: 0x5b5651, transparent: true, depthWrite: false, flatShading: true }), root);
    const shock = this.fxMesh(this.ringGeo, decal(0xfff1d0, 0.6), root);
    shock.position.y = 0.8;
    shock.renderOrder = 9;
    this.group.add(root);
    this.fx.push({
      root,
      t: 0,
      dur: 1.8,
      update(u) {
        const f = Math.min(1, u / 0.3);
        const w = Math.min(1, u / 0.55);
        fire.scale.setScalar(4 + 24 * (1 - (1 - f) * (1 - f)));
        fire.position.y = 6 + 10 * f;
        fire.material.opacity = 1 - f;
        fire.visible = f < 1;
        smoke.scale.set(12 + 26 * u, 10 + 22 * u, 12 + 26 * u);
        smoke.position.y = 10 + 60 * u;
        smoke.material.opacity = 0.6 * (1 - u);
        shock.scale.setScalar(BLAST.kill + (BLAST.panic - BLAST.kill) * (1 - (1 - w) * (1 - w)));
        shock.material.opacity = 0.6 * (1 - w);
        shock.visible = w < 1;
      },
    });
    const { m, pos, q } = this.tmp;
    const r = BLAST.kill + 3;
    this.scorch.setMatrixAt(this.scorchNext, m.compose(pos.set(x, 0.48, y), q.identity(), new V3(r, 1, r)));
    this.scorch.instanceMatrix.needsUpdate = true;
    this.scorchNext = (this.scorchNext + 1) % SCORCH_CAP;
    this.scorch.count = Math.min(SCORCH_CAP, this.scorch.count + 1);
  }

  private puff(x: number, h: number, y: number): void {
    const root = new THREE.Group();
    root.name = 'puff';
    root.position.set(x, h, y);
    const smoke = this.fxMesh(this.ico0, new THREE.MeshLambertMaterial({ color: 0xd8d4cc, transparent: true, depthWrite: false, flatShading: true }), root);
    this.group.add(root);
    this.fx.push({
      root,
      t: 0,
      dur: 0.9,
      update(u) {
        smoke.scale.setScalar(2 + 8 * u);
        smoke.position.y = 14 * u;
        smoke.material.opacity = 0.7 * (1 - u);
      },
    });
  }

  /** The laser: a bolt from the muzzle to where it landed, and a flash there (bigger for a kill). */
  private beam(gun: Gun, x: number, h: number, y: number, result: string): void {
    const root = new THREE.Group();
    root.name = 'laser';
    const from = new V3(gun.x + Math.cos(gun.aim) * 9, GUN_Y + 2.4, gun.y + Math.sin(gun.aim) * 9);
    const to = new V3(x, h, y);
    const len = from.distanceTo(to);
    const kill = result === 'head' || result === 'torso';
    const hit = kill || result === 'hit';
    const mat = () => new THREE.MeshBasicMaterial({ color: 0xff4a3a, transparent: true, depthWrite: false, fog: false });
    const beam = this.fxMesh(unitBox, mat(), root);
    const core = this.fxMesh(unitBox, mat(), root);
    core.material.color.set(0xfff0e0);
    const dir = to.clone().sub(from).normalize();
    for (const m of [beam, core]) {
      m.position.copy(from).lerp(to, 0.5);
      m.quaternion.setFromUnitVectors(AX_X, dir);
    }
    const flash = this.fxMesh(this.ico0, mat(), root);
    flash.position.copy(to);
    flash.material.color.set(kill ? 0xfff6c8 : hit ? 0xffb070 : 0xd8c8a0);
    const muzzle = this.fxMesh(this.ico0, mat(), root);
    muzzle.position.copy(from);
    this.group.add(root);
    this.fx.push({
      root,
      t: 0,
      dur: kill ? 0.7 : 0.45,
      update(u) {
        const b = Math.max(0, 1 - u * 3); // the bolt is gone in the first third
        beam.scale.set(len, 1.5 * b + 0.01, 1.5 * b + 0.01);
        beam.material.opacity = 0.55 * b;
        core.scale.set(len, 0.5 * b + 0.01, 0.5 * b + 0.01);
        core.material.opacity = b;
        beam.visible = core.visible = b > 0;
        muzzle.scale.setScalar(1 + 2.5 * b);
        muzzle.material.opacity = b;
        muzzle.visible = b > 0;
        flash.scale.setScalar((kill ? 4 : hit ? 2.5 : 1.5) + (kill ? 14 : hit ? 6 : 5) * u);
        flash.material.opacity = 0.9 * (1 - u);
      },
    });
  }

  update(sim: FlockSim, dt: number, time: number): void {
    this.time = time;
    const a = assault;
    if (sim.run !== a.run) assaultReset(sim);
    if (this.guns.length !== a.guns.length || this.guns.some((g, i) => g.gun !== a.guns[i])) this.reset();
    for (const T of a.teams as Team[]) {
      const tv = this.teams.get(T);
      if (!tv) continue;
      const fleeing = T.state === 'flee';
      const running = T.state === 'run' || fleeing;
      const setting = T.state === 'setup';
      const away = T.state === 'away';
      const at = teamAt(T);
      // side by side across the direction of travel, swinging onto the fence line over the last strides
      const k = smoothstep(120, 0, T.runLen - T.prog);
      const wx = lerp(-at.dy * T.flip, T.tx, k);
      const wy = lerp(at.dx * T.flip, T.ty, k);
      const e = tv.px === null ? 1 : ease(6, dt);
      if (tv.px === null) tv.px = wx;
      tv.px += (wx - tv.px) * e;
      tv.py += (wy - tv.py) * e;
      tv.drop *= Math.exp(-3 * dt);
      tv.kick *= Math.exp(-9 * dt);
      tv.wolves.forEach((w, i) => {
        const o = i ? -11 : 11;
        const sw = T.wolves[i]!;
        if (!sw.alive) {
          // shot dead: he drops where he stood and stays there
          w.fall += (1 - w.fall) * ease(7, dt);
          w.root.visible = true;
          w.root.position.set(sw.x, 3.2 * w.fall, sw.y);
          w.root.rotation.set(((w.fall * Math.PI) / 2) * (i ? -1 : 1), -(w.yaw || 0), 0);
          w.up += (0 - w.up) * ease(7, dt);
          w.pivot.rotation.z = w.up;
          w.head.rotation.z = -0.5 * w.fall;
          w.legs.forEach((leg, kk) => {
            leg.rotation.z = (kk < 2 ? 0.5 : -0.4) * w.fall;
          });
          return;
        }
        w.root.visible = !away; // routed and over the hills: out of sight until they start back
        const yaw = fleeing
          ? Math.atan2(-at.dy, -at.dx)
          : running
            ? Math.atan2(at.dy, at.dx)
            : i
              ? Math.atan2(-T.ty * o, -T.tx * o) // the loader faces the tube
              : Math.atan2(T.iny, T.inx); // the gunner watches the fall of shot
        const dip = setting ? 0.6 + 0.4 * Math.sin(time * 9 + i * 2) : i ? tv.drop : 0;
        const x = at.x + (tv.px ?? 0) * o;
        const y = at.y + tv.py * o;
        this.poseWolf(w, x, y, yaw, running ? Math.min(T.speed, 200) : 0, running || away ? 0 : 1, dip, dt, running ? this.env.groundHeight(x, y) : 0);
      });
      const built = T.built ? 1 : setting ? 1 - T.timer / BLAST.setup : 0; // once up, the mortar stays put while its crew is routed
      tv.mortar.root.visible = built > 0.02;
      tv.mortar.root.scale.setScalar(Math.max(0.02, built) * 1.2);
      tv.mortar.tube.position.y = -2.2 * tv.kick;
    }

    // the fence guns: the manned one tracks the dog's target, the rest swing back to point straight out
    const { m, m2, q, pos } = this.tmp;
    let n = 0;
    for (const gv of this.guns) {
      const gun = gv.gun;
      const manned = a.battle && a.battle.gun === gun && a.battle.state === 'shoot';
      // the prototype's view wrote gun.aim back home here; this view only reads the sim, so the
      // swing home lives in the view's own yaw
      gv.yaw += angleDiff(manned ? gun.aim : Math.atan2(gun.ny, gun.nx), gv.yaw) * ease(manned ? 12 : 2, dt);
      m.makeTranslation(gun.x, GUN_Y, gun.y);
      this.gunPins.setMatrixAt(n, m2.multiplyMatrices(m, this.models.gun.pinMatrix));
      m2.compose(pos.set(gun.x, GUN_Y + this.models.gun.swivelY, gun.y), q.setFromAxisAngle(AX_Y, -gv.yaw), ONE);
      this.gunBodies.setMatrixAt(n, m2);
      this.gunGlow.setMatrixAt(n, m2);
      n++;
    }
    this.gunPins.count = this.gunBodies.count = this.gunGlow.count = n;
    for (const im of [this.gunPins, this.gunBodies, this.gunGlow]) im.instanceMatrix.needsUpdate = true;

    for (const sh of a.shells as Shell[]) {
      const sv = this.shells.get(sh);
      if (!sv) continue;
      const u = Math.min(1, sh.t / BLAST.flight);
      const du = 0.02;
      const at = (v: number) => pos.set(lerp(sh.x0, sh.x1, v), 14 + 4 * BLAST.apex * v * (1 - v) - 14 * v, lerp(sh.y0, sh.y1, v));
      sv.mesh.position.copy(at(u));
      sv.mesh.lookAt(at(u + du));
      const rr = BLAST.stun * (1.7 - 0.7 * u); // the warning ring closes on the stun radius as the round comes in
      sv.ring.scale.set(rr, 1, rr);
      (sv.ring.material as THREE.MeshBasicMaterial).opacity = 0.35 + 0.5 * u * (0.6 + 0.4 * Math.sin(time * 14));
    }
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i]!;
      f.t += dt;
      if (f.t >= f.dur) {
        this.free(f.root);
        this.fx.splice(i, 1);
      } else f.update(f.t / f.dur);
    }
    // seeing stars
    let ns = 0;
    const SC = (sim.p.L / 12) * 0.9;
    for (const [s] of a.stunned as Map<{ pos: { x: number; y: number } }, unknown>) {
      for (let k = 0; k < 3 && ns < STAR_CAP; k++, ns++) {
        const ang = time * 4 + k * 2.094 + s.pos.x;
        pos.set(s.pos.x + Math.cos(ang) * 4.5 * SC, (11 + Math.sin(time * 6 + k) * 0.8) * SC, s.pos.y + Math.sin(ang) * 4.5 * SC);
        this.stars.setMatrixAt(ns, m.compose(pos, q.setFromAxisAngle(AX_Y, ang * 2), ONE));
      }
    }
    this.stars.count = ns;
    this.stars.instanceMatrix.needsUpdate = true;
    this.status = this.statusText(sim);
  }

  flashNote(text: string): void {
    this.note = text;
    this.noteUntil = this.time + 3;
  }

  private statusText(sim: FlockSim): string {
    const a = assault;
    const teams = a.teams as Team[];
    const want = Math.round(ASSAULT.teams);
    const firing = teams.filter((T) => T.state === 'fire').length;
    const tally = `rounds ${a.rounds} · killed ${a.dead} · stunned ${a.stunned.size} · panicked ${a.panicked.size}`;
    const routed = teams.filter((T) => T.state === 'flee' || T.state === 'away');
    const back = () => Math.ceil(Math.min(...routed.map((T) => T.back)));
    let text = !want
      ? 'no wolves (0 teams)'
      : !teams.length
        ? `wolves arrive in ${Math.max(0, Math.ceil(ASSAULT.delay - a.t))}s`
        : sim.run.finished
          ? `cease fire — ${tally}`
          : firing
            ? `${firing} mortar${firing > 1 ? 's' : ''} firing — ${tally}`
            : teams.some((T) => T.state === 'setup')
              ? 'wolves setting up the mortar…'
              : teams.some((T) => T.state === 'run')
                ? 'wolves inbound!'
                : routed.length
                  ? `wolves driven off — back in ${back()}s`
                  : 'wolves wiped out 🐕';
    if (firing && routed.length) text += `\n${routed.length} team${routed.length > 1 ? 's' : ''} driven off — back in ${back()}s`;
    if (a.shots || a.wolvesDead) text += `\nlaser shots ${a.shots} · wolves killed ${a.wolvesDead}`;
    if (a.battle) text += a.battle.state === 'run' ? '\nbattle stations — dog running to the gun' : '\nbattle stations — dog on the gun';
    else if (this.time < this.noteUntil) text += '\n' + this.note;
    return text;
  }
}

