import * as THREE from 'three';
import { createLoaders } from './assets/loaders';
import { seedFrom } from './core/rng';
import { Game } from './game/game';
import { parseMode } from './game/modes';
import { loadSound } from './game/sound';
import { loadModels } from './game/view/models';
import { App, freshSeed } from './ui/app';
import './ui/game.css';
import { installMenu } from './ui/menu';
import { installMobile } from './ui/mobile';
import { WeldFeedback } from './weld/feedback';
import { smokeParams } from './weld/stats';

/**
 * Entry point: renderer, models, game, page UI, frame loop. The sheepdog sim (src/game/sim/,
 * ported from web/sheep/lib/) runs in fixed 1/60 s ticks (src/core/loop.ts) driven by the session
 * (src/game/session.ts); the view (src/game/view.ts) draws it with the asset library's models.
 *
 * URL knobs: ?mode=pasture|competition|assault skips the start menu, ?seed=N pins the course,
 * ?cam=orbit|top|handler|dog picks the starting camera. Dev server / smoke builds also install
 * `window.__weld` (src/weld/bridge.ts) and honour `?smoke=1&frames=N` (src/weld/smoke.ts).
 *
 * Report a bug: the pause menu (src/ui/menu.ts: ☰ in the centre stack, or Esc) and F8 open Weld's
 * feedback dialog (src/weld/feedback/, vendored). Logging: `[channel]` prefixed lines.
 */
const MAX_PIXEL_RATIO = 2; // phones report 3+; 2 keeps fill rate within mobile budgets

async function start(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#game');
  const stage = document.getElementById('stage');
  if (!canvas || !stage) throw new Error('index.html has no <canvas id="game"> in #stage');
  const params = new URLSearchParams(location.search);
  const smoke = smokeParams(location.search);
  const pinned = params.get('seed');
  // a pinned ?seed= (and smoke runs, which default to 1) replay a course; otherwise each load draws a new one
  const seed = pinned !== null || smoke.smoke ? seedFrom(pinned, 1) : freshSeed();
  const urlMode = parseMode(params.get('mode'));
  const mode = urlMode ?? 'pasture';
  const coarse = matchMedia('(pointer: coarse)').matches;
  installMobile(document);
  console.info(`[game] start mode=${urlMode ?? 'menu'} seed=${seed} three r${THREE.REVISION} build=${import.meta.env.MODE}`);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
  const size = () => [Math.max(1, stage.clientWidth), Math.max(1, stage.clientHeight)] as const;
  renderer.setSize(...size(), false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping; // the prototype's look: no tone mapping

  const loaders = createLoaders(renderer);
  const [models, audio] = await Promise.all([loadModels(loaders, renderer), loadSound()]);
  const [w, h] = size();
  const game = new Game({ mode, seed, models, dom: canvas, aspect: w / h, coarse });
  const render = () => renderer.render(game.view.scene, game.view.camera);
  const resize = () => {
    const [sw, sh] = size();
    renderer.setSize(sw, sh, false);
    game.view.resize(sw, sh);
  };
  new ResizeObserver(resize).observe(stage);
  resize();

  let paused = false;
  let menuPaused = false;
  let onFrame: () => void = () => {};

  if (__WELD_BRIDGE__) {
    const { installBridge } = await import('./weld/bridge');
    const installed = installBridge({ game, renderer, render, smoke: smoke.smoke, setPaused: (p) => (paused = p) });
    onFrame = installed.frameRendered;
    if (audio) {
      const { installAudition } = await import('./weld/audio/audition');
      installAudition(audio, window as unknown as Record<string, unknown>);
    }
    if (smoke.smoke) {
      // The smoke runner owns the frame loop: one fixed tick per frame, no real-time stepping, no UI.
      document.getElementById('side')!.hidden = true;
      document.getElementById('center-stack')!.hidden = true;
      render();
      onFrame();
      await runSmokeRun(game, renderer, installed.bridge, render, seed, smoke);
      return;
    }
  }

  const app = new App(document, game);
  if (__WELD_BRIDGE__) {
    // dev / smoke builds: the sound's played log on the `[sound]` console channel and on window
    app.sound.backend.log = true;
    window.__sheepSound = {
      played: () => app.sound.backend.played.slice(),
      state: () => app.sound.state(),
      sim: () => game.session.sim,
      messUp: () => app.sound.messUp(),
    };
  }
  app.setCamera(params.get('cam'));
  if (urlMode) app.startMode(urlMode, seed);
  else {
    game.view.startIntro();
    app.openStart();
  }
  console.info(`[scene] loaded: ${game.view.scene.children.length} objects, audio ${audio ? 'on' : 'off'}, ${w}x${h} @${renderer.getPixelRatio()}x`);

  // Report a bug (not in smoke runs). Dev and smoke builds are never stamped: skip the stamp fetch.
  const feedback = WeldFeedback.init({
    canvas,
    beforeCapture: render,
    engineVersion: THREE.REVISION,
    ...(__WELD_BRIDGE__ ? { stamp: null } : {}),
  });
  void feedback.then((c) => {
    const s = c.opts.stamp;
    console.info(s ? `[game] build ${s.version} (${s.build}, ${s.commit.slice(0, 8)}, ${s.config})` : '[game] dev build');
  });
  const menu = installMenu(document, {
    setPaused: (p) => {
      if (p !== menuPaused) console.info(`[ui] ${p ? 'paused' : 'resumed'}`);
      menuPaused = p;
      app.sound.setHeld('menu', p); // the pause menu holds every sound
    },
    report: () => WeldFeedback.open(),
    canForget: async () => !(await feedback).dev,
    forget: () => WeldFeedback.forget(),
  });
  // the ☰ button lives in the centre stack's top row (the pad owns the top-right corner)
  const menuBtn = document.querySelector('.game-menu-button');
  if (menuBtn) document.querySelector('#center-stack .top')?.appendChild(menuBtn);
  WeldFeedback.on('closed', () => menu.state.reportClosed());
  WeldFeedback.on('opened', () => console.info('[ui] report dialog opened'));
  WeldFeedback.on('sent', ({ report_id }) => console.info(`[ui] report sent ${report_id ?? ''}`));
  WeldFeedback.on('queued', ({ report_id, code }) => console.info(`[ui] report queued ${report_id ?? ''} ${code ?? ''}`));
  WeldFeedback.on('failed', ({ code, message }) => console.warn(`[ui] report not sent: ${code ?? ''} ${message ?? ''}`));

  let last = performance.now();
  renderer.setAnimationLoop((now: number) => {
    // Clamp long gaps (tab in background, debugger) so the sim doesn't fast-forward (params.maxFrameDelta).
    const elapsed = Math.min(Math.max(0, (now - last) / 1000), 0.25);
    last = now;
    if (!paused) {
      // The start menu and the pause menu hold the game (the camera's intro waits too).
      game.frame(menuPaused || app.menuOpen ? 0 : elapsed);
      app.frame(elapsed);
    }
    audio?.update(game.view.camera);
    render();
    onFrame();
  });
}

async function runSmokeRun(
  game: Game,
  renderer: THREE.WebGLRenderer,
  bridge: import('./weld/bridge').WeldBridge,
  render: () => void,
  seed: number,
  smoke: { frames: number; warmup: number },
): Promise<void> {
  const { runSmoke } = await import('./weld/smoke');
  await runSmoke({ game, renderer, bridge, render }, { seed, ...smoke });
}

start().catch((err: unknown) => {
  console.error('[game] failed to start:', err);
  document.body.dataset.weldError = String(err);
  const el = document.getElementById('boot-error');
  if (el) {
    el.style.display = 'block';
    el.textContent = `The game failed to start.\n\n${String(err)}`;
  }
});
