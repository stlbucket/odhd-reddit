import * as THREE from 'three';
import { createLoaders, type Loaders } from '../assets/loaders';
import type { Game } from '../game/game';
import type { SmokeResult } from './smoke';

/**
 * `window.__weld`: the agent bridge. Agents call it through a browser automation tool's
 * `evaluate` (Chrome DevTools MCP `evaluate_script`, Playwright MCP `browser_evaluate`), e.g.
 *
 *   await window.__weld.ready                    // first frame rendered
 *   window.__weld.scene({ maxDepth: 3 })         // scene graph as JSON
 *   window.__weld.rendererInfo()                 // draw calls, triangles, GPU memory counts
 *   window.__weld.camera()                       // camera pose
 *   window.__weld.state()                        // game state (seed, tick, mode, score, penned, bodies)
 *   await window.__weld.goTo({ seed: 7, tick: 120 })  // replay to an exact state (pauses)
 *   window.__weld.resume()                       // back to real time after goTo
 *   await window.__weld.previewAsset({ url: 'assets/Crate/SM_Crate.glb' })  // asset in the scene, framed
 *   window.__weld.clearPreview()                 // take it out again
 *   window.__weld.smokeResult                    // ?smoke=1 stats, once the run finishes
 *
 * Every method returns plain JSON. Dev server and `vite build --mode smoke` only: main.ts
 * imports this module behind `__WELD_BRIDGE__`, so a plain `vite build` leaves it out (T1
 * checks that `__weld` is absent from dist/).
 */
export const BRIDGE_VERSION = 1;

export interface SceneNode {
  name: string;
  type: string;
  visible: boolean;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  userData?: Record<string, unknown>;
  mesh?: { geometry: string; vertices: number; material: string; castShadow: boolean; instances?: number };
  children?: SceneNode[];
  /** Children left out because of `maxDepth` / `maxNodes`. */
  truncated?: number;
}

export interface SceneOptions {
  /** Levels below the root to include (default 8). */
  maxDepth?: number;
  /** Stop after this many nodes (default 2000). */
  maxNodes?: number;
  /** Dump the subtree under the first object with this name instead of the whole scene. */
  root?: string;
}

export interface CameraPose {
  name: string;
  type: string;
  position: [number, number, number];
  quaternion: [number, number, number, number];
  rotation: [number, number, number];
  direction: [number, number, number];
  fov?: number;
  aspect?: number;
  near: number;
  far: number;
}

export interface GoToState {
  /** Restart the simulation from this seed (default: the current seed). */
  seed?: number;
  /** Run this many fixed ticks from tick 0 (default 0). */
  tick?: number;
  /** Then place the camera. */
  camera?: { position: [number, number, number]; lookAt?: [number, number, number] };
  /**
   * Any other key of a `.weld/project.toml` `[[snapshot.states]]` entry (`bot = true`) arrives
   * here unchanged (`weld help snapshot`): read the ones your game supports.
   */
  [key: string]: unknown;
}

/** What `previewAsset` shows: one glTF model placed in the game's scene and framed. */
export interface PreviewAssetOptions {
  /** URL of a .glb, relative to the page (e.g. `assets/<Slot>/SM_<Slot>.glb`). */
  url: string;
  /** Where its base sits (default the origin: centred on x/z, resting on y = 0). */
  position?: [number, number, number];
  /** Place the camera here instead of framing the model along the game camera's view direction. */
  camera?: { position: [number, number, number]; lookAt?: [number, number, number] };
  /** Hide the other meshes while the preview is up, except shadow-only scenery like the ground (default true). */
  isolate?: boolean;
}

export interface PreviewAssetResult {
  ok: true;
  /** Bounding box size in metres (three.js units). */
  size: [number, number, number];
  triangles: number;
  meshes: number;
  camera: CameraPose;
}

export interface WeldBridge {
  version: number;
  /** Resolves when the first frame has been rendered. */
  ready: Promise<void>;
  firstFrame: boolean;
  /** `performance.now()` at the first rendered frame (ms since navigation). */
  firstFrameAt: number | null;
  /** `?smoke=1` is running (or ran). */
  smoke: boolean;
  /** The smoke stats once the run finished (also logged as one `WELD_SMOKE_JSON {...}` line). */
  smokeResult: SmokeResult | null;
  /** Console errors, uncaught exceptions and unhandled rejections since load. */
  errors: string[];
  scene(opts?: SceneOptions): SceneNode | null;
  rendererInfo(): RendererInfo;
  camera(): CameraPose;
  /** Seed, tick, mode, score, penned … and the sheep + dog positions (`bodies`, world units). */
  state(): ReturnType<Game['state']> & { bodies: ReturnType<Game['bodies']> };
  /** Restart from a seed and run exact ticks, then pause real-time stepping so the state holds. */
  goTo(state: GoToState): Promise<{ seed: number; tick: number }>;
  /** Resume real-time stepping (after `goTo`). */
  resume(): void;
  /**
   * Load a model into the game's scene with the game's lights, frame it from the game camera's
   * angle, render and pause (Weld's asset judge takes its in-game shot this way). Throws when
   * the model can't be loaded.
   */
  previewAsset(opts: PreviewAssetOptions): Promise<PreviewAssetResult>;
  /** Remove the previewed model and show what `previewAsset` hid. */
  clearPreview(): void;
}

export interface RendererInfo {
  renderer: string;
  vendor: string;
  webgl: string;
  pixelRatio: number;
  size: [number, number];
  render: { frame: number; calls: number; triangles: number; points: number; lines: number };
  memory: { geometries: number; textures: number };
  programs: number;
}

const round = (v: number) => Math.round(v * 1e4) / 1e4;
const v3 = (v: { x: number; y: number; z: number }): [number, number, number] => [round(v.x), round(v.y), round(v.z)];

function jsonSafe(data: Record<string, unknown>): Record<string, unknown> | undefined {
  try {
    const s = JSON.stringify(data);
    return s && s !== '{}' ? (JSON.parse(s) as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

/** The scene graph as plain JSON. */
export function dumpScene(root: THREE.Object3D, opts: SceneOptions = {}): SceneNode {
  const maxDepth = opts.maxDepth ?? 8;
  const maxNodes = opts.maxNodes ?? 2000;
  let budget = maxNodes;
  const visit = (o: THREE.Object3D, depth: number): SceneNode => {
    budget--;
    const node: SceneNode = {
      name: o.name,
      type: o.type,
      visible: o.visible,
      position: v3(o.position),
      rotation: v3(o.rotation),
      scale: v3(o.scale),
    };
    const ud = jsonSafe(o.userData);
    if (ud) node.userData = ud;
    if (o instanceof THREE.Mesh) {
      const g = o.geometry as THREE.BufferGeometry;
      const m = Array.isArray(o.material) ? o.material : [o.material];
      node.mesh = {
        geometry: g.type,
        vertices: g.getAttribute('position')?.count ?? 0,
        material: m.map((x: THREE.Material) => x.name || x.type).join(','),
        castShadow: o.castShadow,
      };
      if (o instanceof THREE.InstancedMesh) node.mesh.instances = o.count;
    }
    if (o.children.length) {
      if (depth >= maxDepth) {
        node.truncated = o.children.length;
      } else {
        node.children = [];
        for (const c of o.children) {
          if (budget <= 0) {
            node.truncated = o.children.length - node.children.length;
            break;
          }
          node.children.push(visit(c, depth + 1));
        }
      }
    }
    return node;
  };
  return visit(root, 0);
}

/** What the GPU is running on, from WEBGL_debug_renderer_info when the browser exposes it. */
export function rendererStrings(renderer: THREE.WebGLRenderer): { renderer: string; vendor: string; webgl: string } {
  const gl = renderer.getContext();
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const str = (v: unknown) => (typeof v === 'string' ? v : 'unknown');
  return {
    renderer: str(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)),
    vendor: str(dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR)),
    webgl: str(gl.getParameter(gl.VERSION)),
  };
}

export function rendererInfo(renderer: THREE.WebGLRenderer): RendererInfo {
  const size = renderer.getSize(new THREE.Vector2());
  const { render, memory, programs } = renderer.info;
  return {
    ...rendererStrings(renderer),
    pixelRatio: renderer.getPixelRatio(),
    size: [size.x, size.y],
    render: { frame: render.frame, calls: render.calls, triangles: render.triangles, points: render.points, lines: render.lines },
    memory: { geometries: memory.geometries, textures: memory.textures },
    programs: programs?.length ?? 0,
  };
}

export function cameraPose(camera: THREE.Camera): CameraPose {
  const dir = camera.getWorldDirection(new THREE.Vector3());
  const q = camera.quaternion;
  const pose: CameraPose = {
    name: camera.name,
    type: camera.type,
    position: v3(camera.position),
    quaternion: [round(q.x), round(q.y), round(q.z), round(q.w)],
    rotation: v3(camera.rotation),
    direction: v3(dir),
    near: (camera as THREE.PerspectiveCamera).near,
    far: (camera as THREE.PerspectiveCamera).far,
  };
  if (camera instanceof THREE.PerspectiveCamera) {
    pose.fov = camera.fov;
    pose.aspect = round(camera.aspect);
  }
  return pose;
}

/** Capture console errors, uncaught exceptions and unhandled rejections into `errors`. */
export function captureErrors(errors: string[], limit = 200): void {
  const push = (msg: string) => {
    if (errors.length < limit) errors.push(msg);
  };
  const original = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    push(args.map((a) => (a instanceof Error ? `${a.name}: ${a.message}` : String(a))).join(' '));
    original(...args);
  };
  window.addEventListener('error', (e) => push(`uncaught: ${e.message} (${e.filename}:${e.lineno})`));
  window.addEventListener('unhandledrejection', (e) => push(`unhandled rejection: ${String(e.reason)}`));
}

/** Name of the object `previewAsset` adds to the scene. */
export const PREVIEW_NAME = '__weld_preview';

/**
 * Camera placement that frames a box of `size` centred at `center`, looking along `direction`
 * (the game camera's), for a vertical field of view of `fovDeg` and an `aspect` ratio.
 */
export function framePreview(
  center: [number, number, number],
  size: [number, number, number],
  direction: [number, number, number],
  fovDeg: number,
  aspect: number,
): { position: [number, number, number]; lookAt: [number, number, number] } {
  const radius = Math.max(0.05, Math.hypot(size[0], size[1], size[2]) / 2);
  const vfov = (Math.max(1, Math.min(170, fovDeg)) * Math.PI) / 180;
  const hfov = 2 * Math.atan(Math.tan(vfov / 2) * Math.max(0.1, aspect));
  const distance = (radius / Math.sin(Math.min(vfov, hfov) / 2)) * 1.15;
  let d = new THREE.Vector3(...direction);
  if (d.lengthSq() < 1e-8) d = new THREE.Vector3(-0.5, -0.45, -0.75);
  d.normalize();
  const c = new THREE.Vector3(...center);
  const p = c.clone().addScaledVector(d, -distance);
  return { position: v3(p), lookAt: v3(c) };
}

export interface BridgeHost {
  game: Game;
  renderer: THREE.WebGLRenderer;
  /** Render one frame now (after goTo). */
  render(): void;
  /** Stop/restart real-time stepping in main.ts's frame loop. */
  setPaused(paused: boolean): void;
  smoke: boolean;
}

/** Install `window.__weld`. Returns a callback main.ts calls after each rendered frame. */
export function installBridge(host: BridgeHost): { frameRendered(): void; bridge: WeldBridge } {
  let resolveReady: () => void = () => {};
  const ready = new Promise<void>((r) => (resolveReady = r));
  const errors: string[] = [];
  captureErrors(errors);
  let loaders: Loaders | null = null;
  let hidden: THREE.Object3D[] = [];
  const clearPreview = () => {
    const scene = host.game.view.scene;
    for (const old of scene.children.filter((o) => o.name === PREVIEW_NAME)) scene.remove(old);
    for (const o of hidden) o.visible = true;
    hidden = [];
  };
  const bridge: WeldBridge = {
    version: BRIDGE_VERSION,
    ready,
    firstFrame: false,
    firstFrameAt: null,
    smoke: host.smoke,
    smokeResult: null,
    errors,
    scene(opts = {}) {
      const scene = host.game.view.scene;
      const root = opts.root ? scene.getObjectByName(opts.root) : scene;
      return root ? dumpScene(root, opts) : null;
    },
    rendererInfo: () => rendererInfo(host.renderer),
    camera: () => cameraPose(host.game.view.camera),
    state: () => ({ ...host.game.state(), bodies: host.game.bodies() }),
    async goTo(state) {
      host.setPaused(true);
      // `mode` (pasture | competition | assault) switches the game mode first; default: the current one
      host.game.reset(state.seed ?? host.game.seed, typeof state.mode === 'string' ? state.mode : undefined);
      host.game.runTicks(Math.max(0, Math.floor(state.tick ?? 0)));
      const cam = host.game.view.camera;
      if (state.camera) {
        cam.position.fromArray(state.camera.position);
        if (state.camera.lookAt) cam.lookAt(...state.camera.lookAt);
        cam.updateMatrixWorld();
      }
      host.render();
      return { seed: host.game.seed, tick: host.game.loop.tick };
    },
    resume: () => host.setPaused(false),
    async previewAsset(opts) {
      host.setPaused(true);
      loaders ??= createLoaders(host.renderer);
      const gltf = await loaders.gltf.loadAsync(opts.url);
      clearPreview();
      const scene = host.game.view.scene;
      const root = gltf.scene;
      root.name = PREVIEW_NAME;
      let triangles = 0;
      let meshes = 0;
      root.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = true;
          o.receiveShadow = true;
          meshes++;
          const g = o.geometry as THREE.BufferGeometry;
          triangles += (g.index ? g.index.count : (g.getAttribute('position')?.count ?? 0)) / 3;
        }
      });
      // Base on the floor at `position`, centred on x/z.
      const box = new THREE.Box3().setFromObject(root);
      const at = new THREE.Vector3(...(opts.position ?? [0, 0, 0]));
      const mid = box.getCenter(new THREE.Vector3());
      root.position.add(new THREE.Vector3(at.x - mid.x, at.y - box.min.y, at.z - mid.z));
      if (opts.isolate ?? true) {
        scene.traverse((o) => {
          if (o instanceof THREE.Mesh && o.visible && (o.castShadow || !o.receiveShadow)) {
            o.visible = false;
            hidden.push(o);
          }
        });
      }
      scene.add(root);
      root.updateMatrixWorld(true);
      const placed = new THREE.Box3().setFromObject(root);
      const size = placed.getSize(new THREE.Vector3());
      const cam = host.game.view.camera;
      if (opts.camera) {
        cam.position.fromArray(opts.camera.position);
        cam.lookAt(...(opts.camera.lookAt ?? v3(placed.getCenter(new THREE.Vector3()))));
      } else {
        const f = framePreview(
          v3(placed.getCenter(new THREE.Vector3())),
          v3(size),
          v3(cam.getWorldDirection(new THREE.Vector3())),
          cam.fov,
          cam.aspect,
        );
        cam.position.fromArray(f.position);
        cam.lookAt(...f.lookAt);
      }
      cam.updateMatrixWorld();
      host.render();
      return { ok: true, size: v3(size), triangles: Math.round(triangles), meshes, camera: cameraPose(cam) };
    },
    clearPreview: () => {
      clearPreview();
      host.render();
    },
  };
  window.__weld = bridge;
  return {
    bridge,
    frameRendered() {
      if (bridge.firstFrame) return;
      bridge.firstFrame = true;
      bridge.firstFrameAt = Math.round(performance.now());
      // Also a DOM signal for tools that wait on selectors instead of evaluating.
      document.documentElement.dataset.weldFirstFrame = '1';
      resolveReady();
    },
  };
}
