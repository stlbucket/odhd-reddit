import * as THREE from 'three';
import { createLoaders } from './assets/loaders';
import { seedFrom } from './core/rng';
import { Game } from './game/game';
import { parseMode, REDDIT_MODES } from './game/modes';
import { replayRun } from './game/runlog';
import { loadSound } from './game/sound';
import { loadModels } from './game/view/models';
import { App, freshSeed } from './ui/app';
import './ui/game.css';
import { installDiag } from './ui/diag';
import { installPrompt } from './ui/install';
import { installMobile } from './ui/mobile';
import { detectPlatform, isUpright } from './ui/platform';
import { QUALITY, type Quality } from './ui/settings';

/**
 * Entry point: renderer, models, game, page UI, frame loop. The sheepdog sim (src/game/sim/,
 * ported from web/sheep/lib/) runs in fixed 1/60 s ticks (src/core/loop.ts) driven by the session
 * (src/game/session.ts); the view (src/game/view.ts) draws it with the asset library's models.
 *
 * URL knobs: ?mode=pasture|competition|assault|jerky|standoff|golden|lamb|black|bell|yearling skips the start menu, ?seed=N pins the course,
 * ?cam=orbit|top|handler|dog picks the starting camera, ?dev-mode=1 shows the dev drawer and capture
 * buttons (and lets D open the drawer). The dev server also puts the sound's played log on
 * `window.__sheepSound`. Logging: `[channel]` prefixed lines.
 */
async function start(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#game');
  const stage = document.getElementById('stage');
  if (!canvas || !stage) throw new Error('index.html has no <canvas id="game"> in #stage');
  const params = new URLSearchParams(location.search);
  const pinned = params.get('seed');
  // a pinned ?seed= replays a course; otherwise each load draws a new one
  const seed = pinned !== null ? seedFrom(pinned, 1) : freshSeed();
  const coarse = matchMedia('(pointer: coarse)').matches;
  document.body.classList.toggle('dev-mode', params.get('dev-mode') === '1'); // settings + capture: src/ui/game.css
  // Reddit's app holds the page upright, and so may a phone: the upright layout and field (src/ui/platform.ts, game.css `html.upright`)
  const platform = detectPlatform(location.search, location.hostname);
  const upright = isUpright(platform, (q) => matchMedia(q).matches);
  const asked = parseMode(params.get('mode'));
  const urlMode = asked && (platform !== 'reddit' || REDDIT_MODES.includes(asked)) ? asked : null; // Reddit has only the two dailies
  const mode = urlMode ?? 'pasture';
  document.documentElement.classList.toggle('reddit', platform === 'reddit');
  document.documentElement.classList.toggle('upright', upright);
  installMobile(document);
  installPrompt(document);
  installDiag(document);
  console.info(`[game] start mode=${urlMode ?? 'menu'} seed=${seed} platform=${platform} three r${THREE.REVISION} build=${import.meta.env.MODE}`);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, QUALITY.high.pixelRatio)); // the settings' quality sets it again below
  const size = () => [Math.max(1, stage.clientWidth), Math.max(1, stage.clientHeight)] as const;
  renderer.setSize(...size(), false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping; // the prototype's look: no tone mapping

  const loaders = createLoaders(renderer);
  const [models, audio] = await Promise.all([loadModels(loaders, renderer), loadSound()]);
  const [w, h] = size();
  const game = new Game({ mode, seed, models, dom: canvas, aspect: w / h, coarse, upright });
  const render = () => renderer.render(game.view.scene, game.view.camera);
  const resize = () => {
    const [sw, sh] = size();
    renderer.setSize(sw, sh, false);
    game.view.resize(sw, sh);
  };
  new ResizeObserver(resize).observe(stage);
  resize();

  // graphics quality (the settings popup): the resolution, and whether the sun casts shadows
  const setQuality = (quality: Quality) => {
    const q = QUALITY[quality];
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, q.pixelRatio));
    game.view.sun.castShadow = q.shadows;
    console.info(`[scene] quality ${quality}: @${renderer.getPixelRatio()}x, shadows ${q.shadows ? 'on' : 'off'}`);
  };
  const app = new App(document, game, { setQuality });
  if (import.meta.env.DEV) {
    // dev server: the sound's played log on the `[sound]` console channel and on window
    app.sound.backend.log = true;
    window.__sheepSound = {
      played: () => app.sound.backend.played.slice(),
      state: () => app.sound.state(),
      sim: () => game.session.sim,
      messUp: () => app.sound.messUp(),
    };
    // …and the run's record (runlog.ts): the log so far, and a replay of it here in the page beside the live game
    window.__sheepRun = {
      log: () => game.session.runLog(),
      verify: () => {
        const log = game.session.runLog();
        const live = JSON.stringify(game.session.bodies());
        const replay = replayRun(log);
        const positions = replay.ok && JSON.stringify(replay.bodies) === live;
        if (replay.ok) console.info(`[run] replayed ${log.ticks} ticks, ${log.inputs.length} inputs: live score ${log.claimed.score}, replay score ${replay.result.score}, positions ${positions ? 'match' : 'DIFFER'}`);
        else console.info(`[run] not replayed: ${replay.message}`);
        return { replay, positions };
      },
    };
  }
  app.setCamera(params.get('cam'));
  if (urlMode) app.startMode(urlMode, seed);
  else {
    game.view.startIntro();
    app.openStart();
  }
  console.info(`[scene] loaded: ${game.view.scene.children.length} objects, audio ${audio ? 'on' : 'off'}, ${w}x${h} @${renderer.getPixelRatio()}x`);

  let last = performance.now();
  renderer.setAnimationLoop((now: number) => {
    // Clamp long gaps (tab in background, debugger) so the sim doesn't fast-forward (params.maxFrameDelta).
    const elapsed = Math.min(Math.max(0, (now - last) / 1000), 0.25);
    last = now;
    // The start menu holds the game (the camera's intro waits too).
    game.frame(app.menuOpen ? 0 : elapsed);
    app.frame(elapsed);
    audio?.update(game.view.camera);
    render();
  });
}

start().catch((err: unknown) => {
  console.error('[game] failed to start:', err);
  document.body.dataset.bootError = String(err);
  const el = document.getElementById('boot-error');
  if (el) {
    el.style.display = 'block';
    el.textContent = `The game failed to start.\n\n${String(err)}`;
  }
});
