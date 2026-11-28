import * as THREE from 'three';
import { createLoaders } from './assets/loaders';
import { seedFrom } from './core/rng';
import { Game } from './game/game';
import { parseMode } from './game/modes';
import { replayRun } from './game/runlog';
import { loadSound } from './game/sound';
import { insetShown, TopInset } from './game/view/inset';
import { loadModels } from './game/view/models';
import { App, freshSeed } from './ui/app';
import './ui/game.css';
import './ui/boot.css';
import { installBoot } from './ui/boot';
import { gateDiag, installDiag } from './ui/diag';
import { installVerify } from './ui/verify';
import { DEV_HOST, hostMode, isUpright, padsOffered, resolveHost } from './ui/host';
import { installPrompt } from './ui/install';
import { installMobile } from './ui/mobile';
import { browserStorage } from './ui/records';
import { flushOnHide, savedStorage } from './ui/saved';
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
  // What the surroundings decide (src/ui/host.ts): the website's values, unless the page was given a config (Reddit's is)
  const hosted = window.__sheepHost !== undefined;
  // the website offers the two main games; with ?dev-mode=1 and no config, every game (host.ts `DEV_HOST`)
  const host = resolveHost(window.__sheepHost ?? (params.get('dev-mode') === '1' ? DEV_HOST : undefined));
  // a host may hold the page upright, and so may a phone: the upright layout and field (game.css `html.upright`)
  const upright = isUpright(host, (q) => matchMedia(q).matches);
  // a game this host does not offer is not opened; with no start menu none is asked for, the page opens the daily game
  const { urlMode, mode } = hostMode(host, host.startMenu ? parseMode(params.get('mode')) : null);
  const root = document.documentElement.classList;
  root.toggle('upright', upright);
  root.toggle('no-install', !host.install); // game.css
  root.toggle('fixed-pad', padsOffered(host.pad).length === 1);
  installMobile(document);
  installPrompt(document);
  installDiag(document);
  // the diagnostics button, and replay mode with it, only for a player the host allows (Reddit: an allow-list)
  const mayDiagnose = gateDiag(document.getElementById('diag-btn'), host.mayDiagnose);
  // the day's course, where the host has one (Reddit: from the post; the website: none), asked while the models load
  const daily = host.daily().catch(() => null);
  // and whether the player's one scored attempt at it is spent, where a server says (plan M5)
  const dayRun = host.dayRun().catch(() => null);
  // and the settings and "seen it" flags it keeps for the player (plan M15), laid over the device's before the page reads one
  const saved = host.saved().catch(() => null);
  installVerify(document, host.verifyRun, daily.then((d) => d?.day ?? null));
  console.info(`[game] start mode=${urlMode ?? (host.startMenu ? 'menu' : mode)} seed=${seed} host=${hosted ? 'config' : 'none'} three r${THREE.REVISION} build=${import.meta.env.MODE}`);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, QUALITY.high.pixelRatio)); // the settings' quality sets it again below
  const size = () => [Math.max(1, stage.clientWidth), Math.max(1, stage.clientHeight)] as const;
  renderer.setSize(...size(), false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping; // the prototype's look: no tone mapping

  const loaders = createLoaders(renderer);
  // the loading screen's bar (plan M9, ui/boot.ts): every file waited for is counted in as it arrives
  const boot = installBoot(document);
  boot.expect(1); // the sound list
  const [models, audio] = await Promise.all([loadModels(loaders, renderer, boot), loadSound().finally(() => boot.arrived())]);
  const [w, h] = size();
  const game = new Game({ mode, seed, models, dom: canvas, aspect: w / h, coarse, upright });
  // the handler and dog views have a small top view of the pasture laid over them (view/inset.ts)
  const inset = new TopInset(stage, canvas);
  const render = () => {
    renderer.render(game.view.scene, game.view.camera);
    if (insetShown(game.view.rig.mode)) inset.render(renderer, game.view.scene, game.view.course.bounds, canvas);
  };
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
  const kv = savedStorage(browserStorage(), await saved, host.save);
  flushOnHide(document, window, kv);
  const app = new App(document, game, { setQuality }, host, kv);
  void mayDiagnose.then((ok) => app.setDiagnostics(ok));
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
  app.setDaily(await daily, await dayRun); // before the first game is picked: the first of a daily kind is the day's
  // a pinned ?seed= is that course; with none, the day's where there is a day, else a new one
  if (!host.startMenu) app.startMode(mode, pinned !== null ? seed : undefined);
  else if (urlMode) app.startMode(urlMode, pinned !== null ? seed : undefined);
  else {
    game.view.startIntro();
    app.openStart();
  }
  console.info(`[scene] loaded: ${game.view.scene.children.length} objects, audio ${audio ? 'on' : 'off'}, ${w}x${h} @${renderer.getPixelRatio()}x`);

  let last = performance.now();
  let drawn = 0;
  renderer.setAnimationLoop((now: number) => {
    // Clamp long gaps (tab in background, debugger) so the sim doesn't fast-forward (params.maxFrameDelta).
    const elapsed = Math.min(Math.max(0, (now - last) / 1000), 0.25);
    last = now;
    // The start menu holds the game (the camera's intro waits too).
    game.frame(app.menuOpen ? 0 : elapsed);
    app.frame(elapsed);
    audio?.update(game.view.camera);
    render();
    // the page is shown once the pasture has been drawn (index.html starts it `booting`, game.css): until then the
    // pad, the bars and an empty or half-made picture showed for a moment, longest on a first load. Two frames: the
    // first compiles the shaders and may be drawn before the layout has settled
    if (drawn < 2 && ++drawn === 2) document.documentElement.classList.remove('booting');
  });
}

start().catch((err: unknown) => {
  console.error('[game] failed to start:', err);
  document.body.dataset.bootError = String(err);
  document.documentElement.classList.remove('booting'); // the error box is in the page
  const el = document.getElementById('boot-error');
  if (el) {
    el.style.display = 'block';
    el.textContent = `The game failed to start.\n\n${String(err)}`;
  }
});
