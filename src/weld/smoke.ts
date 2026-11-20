import type { WebGLRenderer } from 'three';
import type { Game } from '../game/game';
import { rendererStrings, type WeldBridge } from './bridge';
import { fingerprint, frameTimeStats, type FrameTimeStats } from './stats';

/**
 * `?smoke=1&frames=N[&warmup=W][&seed=S]`: a deterministic run. The game restarts from the seed
 * and advances exactly one fixed tick per animation frame for `warmup + frames` frames (so the
 * simulated result is the same on every machine; only the timings differ). Then the stats land
 * on `window.__weld.smokeResult` and in one console line `WELD_SMOKE_JSON {...}`.
 *
 * `scripts/budgets.mjs --smoke <result.json> --profile mobile|desktop` checks a result against
 * `.weld/budgets.json`.
 */
export interface SmokeResult {
  /** No console errors, uncaught exceptions or unhandled rejections during the run. */
  ok: boolean;
  version: 1;
  seed: number;
  frames: number;
  warmup: number;
  /** Fixed ticks simulated (warmup + frames). */
  ticks: number;
  /** Fingerprint of the game state after the run: equal across machines for the same seed/ticks. */
  stateHash: string;
  durationMs: number;
  /** Time between animation frames (what a player feels; capped by the display's refresh). */
  frameMs: FrameTimeStats;
  /** Main-thread time for one tick plus render submission. */
  cpuMs: FrameTimeStats;
  drawCalls: { max: number; last: number };
  triangles: { max: number; last: number };
  memory: { geometries: number; textures: number; jsHeapUsedMB: number | null };
  renderer: { renderer: string; vendor: string; webgl: string };
  pixelRatio: number;
  size: [number, number];
  userAgent: string;
  firstFrameMs: number | null;
  errors: string[];
}

export interface SmokeHost {
  game: Game;
  renderer: WebGLRenderer;
  bridge: WeldBridge;
  render(): void;
}

const nextFrame = () => new Promise<number>((r) => requestAnimationFrame(r));

export async function runSmoke(host: SmokeHost, opts: { seed: number; frames: number; warmup: number }): Promise<SmokeResult> {
  const { game, renderer, bridge } = host;
  game.reset(opts.seed);
  const frameMs: number[] = [];
  const cpuMs: number[] = [];
  let maxCalls = 0;
  let maxTris = 0;
  let last = await nextFrame();
  const start = last;
  const total = opts.warmup + opts.frames;
  for (let i = 0; i < total; i++) {
    const now = await nextFrame();
    const t0 = performance.now();
    game.runTicks(1);
    host.render();
    const cpu = performance.now() - t0;
    if (i >= opts.warmup) {
      frameMs.push(now - last);
      cpuMs.push(cpu);
      maxCalls = Math.max(maxCalls, renderer.info.render.calls);
      maxTris = Math.max(maxTris, renderer.info.render.triangles);
    }
    last = now;
  }
  const mem = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
  const size = renderer.domElement;
  const result: SmokeResult = {
    ok: bridge.errors.length === 0,
    version: 1,
    seed: opts.seed,
    frames: opts.frames,
    warmup: opts.warmup,
    ticks: game.loop.tick,
    stateHash: fingerprint(JSON.stringify(game.bodies())),
    durationMs: Math.round(last - start),
    frameMs: frameTimeStats(frameMs),
    cpuMs: frameTimeStats(cpuMs),
    drawCalls: { max: maxCalls, last: renderer.info.render.calls },
    triangles: { max: maxTris, last: renderer.info.render.triangles },
    memory: {
      geometries: renderer.info.memory.geometries,
      textures: renderer.info.memory.textures,
      jsHeapUsedMB: mem ? Math.round((mem.usedJSHeapSize / 1048576) * 10) / 10 : null,
    },
    renderer: rendererStrings(renderer),
    pixelRatio: renderer.getPixelRatio(),
    size: [size.width, size.height],
    userAgent: navigator.userAgent,
    firstFrameMs: bridge.firstFrameAt,
    errors: [...bridge.errors],
  };
  bridge.smokeResult = result;
  console.log(`WELD_SMOKE_JSON ${JSON.stringify(result)}`);
  document.documentElement.dataset.weldSmoke = result.ok ? 'pass' : 'fail';
  return result;
}
