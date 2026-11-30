/// <reference types="vitest/config" />
import { cpSync, createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, normalize, relative, resolve, sep } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { dailyAt } from './src/game/daily';
import { LIBRARIES, NOTICES_FILE } from './src/ui/credits';

const root = dirname(fileURLToPath(import.meta.url));

/**
 * The glTF decoders three.js ships (Draco, Basis/KTX2), copied from the pinned `three` package
 * into `public/decoders/` before dev and build, so they always match the three revision and the
 * game loads them from its own origin (no CDN; works offline and on itch.io / Cloudflare Pages).
 * `public/decoders/` is generated: it is gitignored. Meshopt's decoder is a JS module and is
 * bundled instead.
 */
export function copyDecoders(dest = join(root, 'public', 'decoders')): void {
  const libs = join(root, 'node_modules', 'three', 'examples', 'jsm', 'libs');
  const sets: [string, string, string[]][] = [
    ['draco/gltf', 'draco', ['draco_decoder.js', 'draco_decoder.wasm', 'draco_wasm_wrapper.js']],
    ['basis', 'basis', ['basis_transcoder.js', 'basis_transcoder.wasm']],
  ];
  for (const [from, to, files] of sets) {
    mkdirSync(join(dest, to), { recursive: true });
    for (const f of files) {
      const src = join(libs, from, f);
      if (!existsSync(src)) throw new Error(`decoder ${src} is missing: run pnpm install`);
      cpSync(src, join(dest, to, f));
    }
  }
}

function decoders(): Plugin {
  return { name: 'sheep-decoders', buildStart: () => copyDecoders() };
}

/**
 * The prototype's sound files (Jason's, web/sheep/audio/: the shepherd's lines and the Pixabay
 * sound effects, with sfx/SOURCES.md) served at `audio-proto/` without a second copy in git: the
 * dev server serves them from web/sheep/audio/, the build copies them (licence file included)
 * into dist/audio-proto/. src/game/audio/backend.ts plays them for every key public/audio/
 * has no sound for yet; this goes away once every key has its files there.
 * The prototype's swearing (shepherd/MessUp.*) is not in this version of the game: never served or copied.
 */
const PROTO_AUDIO = join(root, 'web', 'sheep', 'audio');
const protoFileIsInGame = (file: string): boolean => !/^MessUp\./.test(basename(file));
const PROTO_TYPES: Record<string, string> = { '.mp3': 'audio/mpeg', '.md': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };
const PROTO_CREDITS = `Sheep: where the sounds in this folder come from
- sfx/: library recordings from Pixabay under the Pixabay Content License (sources, authors and edits in sfx/SOURCES.md).
- shepherd/: the shepherd's voice is AI-generated speech made with ElevenLabs (not a human voice recording).
`;

export function protoAudio(): Plugin {
  let outDir = 'dist';
  return {
    name: 'sheep-proto-audio',
    configResolved: (c) => {
      outDir = c.build.outDir;
    },
    configureServer(server) {
      server.middlewares.use('/audio-proto', (req, res, next) => {
        const rel = normalize(decodeURIComponent((req.url ?? '/').split('?')[0]!)).replace(/^([/\\])+/, '');
        const file = join(PROTO_AUDIO, rel);
        if (!file.startsWith(PROTO_AUDIO + sep) || !existsSync(file) || !statSync(file).isFile() || !protoFileIsInGame(file)) return next();
        res.setHeader('Content-Type', PROTO_TYPES[extname(file)] ?? 'application/octet-stream');
        res.setHeader('Content-Length', String(statSync(file).size));
        createReadStream(file).pipe(res);
      });
    },
    writeBundle() {
      const dest = join(resolve(root, outDir), 'audio-proto');
      cpSync(PROTO_AUDIO, dest, { recursive: true, filter: protoFileIsInGame });
      writeFileSync(join(dest, 'CREDITS.txt'), PROTO_CREDITS);
    },
  };
}

/**
 * The 2D page (owner 2026-11-30): the original canvas page, web/sheep/2d.html, with the scripts it loads, at `2d/`
 * beside the game, without a second copy in git: the dev server serves it from web/sheep/, the build copies it into
 * dist/2d/. The start menu's `more games` has a card that links to it (src/game/modes.ts `PAGE_2D`). Three lines are
 * changed on the way: its home link and its pad's `home` button go to this game's start menu, and its sounds are the ones at `audio-proto/`
 * (so the prototype's swearing, which is not there, is silent). Reddit's copy of the build leaves it out (copy-game.sh).
 */
const PROTO_2D = join(root, 'web', 'sheep');
const PROTO_2D_TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
/** Every file of the 2D page, by its path under `2d/`. */
export function proto2dFiles(): Map<string, string> {
  const html = readFileSync(join(PROTO_2D, '2d.html'), 'utf8');
  const home = 'href="index.html"';
  if (!html.includes(home)) throw new Error('web/sheep/2d.html has no home link to rewrite');
  const files = new Map<string, string>([['index.html', html.replace(home, 'href="../index.html"')]]);
  for (const m of html.matchAll(/<script src="((?:lib\/)?[\w.-]+\.js)(?:\?[^"]*)?"/g)) {
    let text = readFileSync(join(PROTO_2D, m[1]!), 'utf8');
    if (m[1] === 'lib/sheep-audio.js') {
      const base = "new URL('../audio/', document.currentScript.src)";
      if (!text.includes(base)) throw new Error('web/sheep/lib/sheep-audio.js: the sounds\' folder is not where it was');
      text = text.replace(base, "new URL('../../audio-proto/', document.currentScript.src)");
    }
    if (m[1] === 'lib/sheep-pad-ui.js') {
      // its `home` button, the one a phone shows: to this game's start menu, not to the 2D page itself
      const menu = "menu.href = 'index.html'";
      if (!text.includes(menu)) throw new Error('web/sheep/lib/sheep-pad-ui.js: the home button is not where it was');
      text = text.replace(menu, "menu.href = '../index.html'");
    }
    files.set(m[1]!, text);
  }
  return files;
}

export function proto2d(): Plugin {
  let outDir = 'dist';
  return {
    name: 'sheep-proto-2d',
    configResolved: (c) => {
      outDir = c.build.outDir;
    },
    configureServer(server) {
      server.middlewares.use('/2d', (req, res, next) => {
        const rel = decodeURIComponent((req.url ?? '/').split('?')[0]!).replace(/^\/+/, '') || 'index.html';
        const text = proto2dFiles().get(rel);
        if (text === undefined) return next();
        res.setHeader('Content-Type', PROTO_2D_TYPES[extname(rel)] ?? 'text/plain; charset=utf-8');
        res.end(text);
      });
    },
    writeBundle() {
      const dest = join(resolve(root, outDir), '2d');
      for (const [rel, text] of proto2dFiles()) {
        mkdirSync(dirname(join(dest, rel)), { recursive: true });
        writeFileSync(join(dest, rel), text);
      }
    },
  };
}

/**
 * The licences of the code that is not ours and ships in the game (plan M19; docs/third-party.md), as one text file
 * beside the page: the build strips comments, and Apache-2.0 asks that its text and notices travel with the code.
 * The texts are read from the pinned packages themselves, never typed out here. The credits tab links to it
 * (src/ui/credits.ts, whose `LIBRARIES` is the list); the dev server serves it, the build writes it, and Reddit's
 * copy of the build has it with everything else.
 */
export function noticesText(modules = join(root, 'node_modules')): string {
  const read = (...path: string[]): string => {
    const file = join(modules, ...path);
    if (!existsSync(file)) throw new Error(`licence file ${file} is missing: run pnpm install`);
    return readFileSync(file, 'utf8').trim();
  };
  const rule = '='.repeat(78);
  const part = (title: string, body: string): string => `${rule}\n${title}\n${rule}\n\n${body}\n`;
  const meshopt = read('three', 'examples', 'jsm', 'libs', 'meshopt_decoder.module.js')
    .split('\n')
    .slice(0, 2)
    .map((l) => l.replace(/^\/\/\s*/, ''))
    .join('\n');
  return [
    'A Flock to Talk About: third-party notices',
    '',
    'Code that is not ours and ships inside the game, with the licence each comes under.',
    '',
    ...LIBRARIES.map((l) => `- ${l.name} (${l.version}): ${l.licence}. ${l.by.replace(/\.$/, '')}.`),
    '',
    part('three.js: MIT', read('three', 'LICENSE')),
    part('Spark: MIT', read('@sparkjsdev', 'spark', 'LICENSE')),
    part('meshoptimizer decoder: MIT', `${meshopt}\n\nThe MIT License's text is the one printed above for three.js.`),
    part('Rapier: Apache-2.0', read('@dimforge', 'rapier3d-compat', 'LICENSE')),
    part('stdlib (@stdlib/math-base-special-sin, cos, asin, atan2, pow, ln and the @stdlib packages they depend on): Apache-2.0', `${read('@stdlib', 'math-base-special-sin', 'NOTICE')}\n\n${read('@stdlib', 'math-base-special-sin', 'LICENSE')}`),
    part('Draco decoder: Apache-2.0', "Google's Draco, the decoder three.js ships (https://github.com/google/draco). The Apache License 2.0's text is the one printed above for Rapier."),
    part('Basis Universal transcoder: Apache-2.0', "Binomial LLC's Basis Universal, the transcoder three.js ships (https://github.com/BinomialLLC/basis_universal). The Apache License 2.0's text is the one printed above for Rapier."),
  ].join('\n');
}

export function notices(): Plugin {
  let outDir = 'dist';
  return {
    name: 'sheep-notices',
    configResolved: (c) => {
      outDir = c.build.outDir;
    },
    configureServer(server) {
      server.middlewares.use(`/${NOTICES_FILE}`, (_req, res) => {
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end(noticesText());
      });
    },
    writeBundle() {
      writeFileSync(join(resolve(root, outDir), NOTICES_FILE), noticesText());
    },
  };
}

/**
 * The audio files this build contains, as the stems `game-audio.json` names them
 * (`audio/Dog/Bark/00`, no extension). src/game/audio/backend.ts plays a slot file only when it
 * is listed here: the sound list can name files that are not in the repo, and fetching those 404s. Listed once at config time; a dev
 * server picks up newly imported files on restart.
 */
export function gameAudioFiles(dir = join(root, 'public', 'audio')): string[] {
  const out = new Set<string>();
  const walk = (d: string): void => {
    if (!existsSync(d)) return;
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(webm|m4a)$/.test(name)) out.add(relative(join(root, 'public'), p).split(sep).join('/').replace(/\.(webm|m4a)$/, ''));
    }
  };
  walk(dir);
  return [...out].sort();
}

/**
 * `pnpm reddit:preview` serves Reddit's page with no Reddit server behind it, so the questions that page asks a
 * server at start-up get their answers here: which day it is (today's, by this machine's clock), and may this player
 * see diagnostics (reddit/app/src/server/routes/diagnostics.ts;
 * on Reddit, an allow-list). The preview says yes, so the menu and replay mode can be tried locally;
 * `ODHD_DIAGNOSTICS=no pnpm reddit:preview` says no, to see the page as a player who is not on the list does.
 * It also keeps the day's scored run (plan M5: `/api/start`, `/api/checkpoint`, `/api/run`, `/api/verify`), by the
 * server's own rules, in memory: one attempt a day until the preview is stopped and started again. And the day's
 * board (plan M6: `/api/board`), of that one player; `ODHD_BOARD=demo pnpm reddit:preview` starts it with made-up runs. And that
 * player's streak (plan M11: `/api/streak`), which begins at nothing each time the preview starts. And the settings and
 * "seen it" flags kept for that player (plan M15: `/api/settings`), in memory too: empty the browser's `localStorage`
 * and they come back; stop the preview and they are gone. And the join (plan M13: `/api/subscribe`): the player is
 * offered `join the community` until they press it, which the preview remembers until it is stopped;
 * `ODHD_JOIN=fail pnpm reddit:preview` has every join refused, to see what a failed one says.
 * And the library's boards (plan M21: `/api/library` and the paths under it), of that one player, over the runs' store.
 * `ODHD_LOGGED_OUT=yes pnpm reddit:preview` (plan M14) has nobody logged in: every answer is the one Reddit's server
 * gives a visitor with no account (`run: { state: 'logged-out' }`, a board with no row of theirs, no streak, no
 * settings, every run refused), to see the page as practice. Its `log in` opens nothing: there is no Reddit to ask.
 * Only `vite preview` has it: never the dev server, never a build.
 */
/** The local preview's one player. */
const PREVIEW_USER = { userId: 't2_preview', username: 'preview' };
/** `ODHD_LOGGED_OUT=yes`: the preview's visitor is not logged in (plan M14). */
const LOGGED_OUT = process.env.ODHD_LOGGED_OUT === 'yes';
/** Who asks, as Reddit's `context.userId` says it: nobody when not logged in. */
const ASKER = LOGGED_OUT ? undefined : PREVIEW_USER.userId;
type Runs = typeof import('./reddit/app/src/server/core/local');
type RunDeps = import('./reddit/app/src/server/core/runs').RunDeps;
type LibDeps = import('./reddit/app/src/server/core/library').LibDeps;
let previewing: Promise<{ runs: Runs; deps: RunDeps; lib: LibDeps }> | null = null;
/**
 * The server's run rules and a store in memory, the first time the preview is asked (never in a build or the dev
 * server). The rules are bundled to one file as the server's are (reddit/app/tools/test-replay.mjs does the same) and
 * loaded from there: naming the file here outright would have every `vite` command read the whole sim with its config.
 */
function previewRuns(): NonNullable<typeof previewing> {
  previewing ??= (async () => {
    const { build } = await import('vite');
    const outDir = join(root, 'node_modules/.cache/odhd-preview');
    await build({
      root,
      configFile: false,
      logLevel: 'warn',
      publicDir: false,
      ssr: { noExternal: true },
      build: { ssr: true, outDir, emptyOutDir: true, minify: false, rollupOptions: { input: join(root, 'reddit/app/src/server/core/local.ts'), output: { format: 'cjs', entryFileNames: 'runs.cjs' } } },
    });
    const runs = createRequire(import.meta.url)(join(outDir, 'runs.cjs')) as Runs;
    const deps: RunDeps = {
      store: runs.memoryStore(),
      // the leaders' replay: a moment later, off the request, as Reddit's background job is
      schedule: (day, userId) => {
        setTimeout(() => void runs.verifyRun(deps, day, userId).catch((error: unknown) => console.warn('[preview] the replay failed:', error)), 50);
        return Promise.resolve();
      },
      now: () => Date.now(),
    };
    // today has its post, as on Reddit once the day's is made: the streak counts up to today (plan M11)
    await deps.store.hSetNX(runs.dayMetaKey(dailyAt(new Date()).day), 'postId', 'preview');
    // `ODHD_BOARD=demo`: today's board begins with seven made-up runs (and one of no points, which is on no board),
    // to see the board's rows, a long name, and the player's own row below the best five
    // `ODHD_BOARD=full` (plan "the board page"): those and 26 more, 33 with points, more than the board page's 25 rows
    if (process.env.ODHD_BOARD === 'demo' || process.env.ODHD_BOARD === 'full') {
      const { day, pasture } = dailyAt(new Date());
      const titles = runs.titlesOf(day, pasture);
      // the least score (to within a third) that earns a title on today's course, so the board shows every title
      const earning = (title: string): number => {
        let score = 500;
        while (titles(score) !== title && score < 1e12) score = Math.round(score * 1.3);
        return score;
      };
      const made: [string, number, boolean][] = [['Bo_Peep', earning('A Flock to Talk About'), true], ['A_Very_Long_Reddit_Username_Here', earning('Trial Champion'), true], ['shep', earning('Head Shepherd'), false], ['OldRoy', earning('Shepherd'), true], ['drover99', earning('Drover'), false], ['fly', earning('Farmhand'), false], ['wool_gatherer', 800, false], ['lost_tourist', 0, false]];
      if (process.env.ODHD_BOARD === 'full') for (let i = 1; i <= 26; i++) made.push([`herder_${String(i).padStart(2, '0')}`, 780 - i * 25, false]);
      for (const [username, score, verified] of made) {
        const userId = `t2_demo_${username}`;
        const summary = { score, penned: 0, ticks: 6_000, won: score > 0, bust: score === 0 };
        await deps.store.set(runs.runKey(day, userId), JSON.stringify({ state: 'finished', userId, username, startedAt: 0, endedAt: 0, summary, verified }));
        await deps.store.zAdd(runs.boardKey(day), { member: userId, score: runs.boardScore(score, summary.ticks) });
      }
      console.info(`[preview] ODHD_BOARD=${process.env.ODHD_BOARD}: day ${day}'s board begins with ${made.length - 1} made-up runs`);
    }
    // the library's boards (plan M21), over the same store: the leaders' replay a moment later, as the day's
    const lib: LibDeps = {
      store: deps.store,
      games: runs.LIB_GAMES,
      schedule: (game, userId) => {
        setTimeout(() => void runs.verifyLibRun(lib, game, userId).catch((error: unknown) => console.warn('[preview] the replay failed:', error)), 50);
        return Promise.resolve();
      },
      now: () => Date.now(),
    };
    // `ODHD_BOARD=demo` or `full`: every library game's board begins with made-up runs too, a dozen, more than it lists
    if (process.env.ODHD_BOARD === 'demo' || process.env.ODHD_BOARD === 'full') {
      for (const g of lib.games) {
        for (let i = 0; i < 12; i++) {
          const userId = `t2_demo_lib_${i}`;
          const summary = { score: 9_000_000 - i * 700_000, penned: 80, ticks: 3_000 + i * 200, won: true, bust: false };
          await lib.store.set(runs.libRunKey(g, userId), JSON.stringify({ state: 'finished', day: 0, userId, username: `herder_${String(i + 1).padStart(2, '0')}`, startedAt: 0, endedAt: 0, summary, verified: i % 3 === 0 }));
          await lib.store.zAdd(runs.libBoardKey(g), { member: userId, score: runs.boardScore(summary.score, summary.ticks) });
        }
      }
      console.info(`[preview] ODHD_BOARD=${process.env.ODHD_BOARD}: each of the library's ${lib.games.length} boards begins with 12 made-up runs`);
    }
    return { runs, deps, lib };
  })();
  return previewing;
}

export function previewApi(): Plugin {
  return {
    name: 'sheep-preview-api',
    configurePreviewServer(server) {
      if (LOGGED_OUT) console.info('[preview] ODHD_LOGGED_OUT=yes: nobody is logged in, every run is practice');
      server.middlewares.use('/api/diagnostics/allowed', (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify({ allowed: process.env.ODHD_DIAGNOSTICS !== 'no', version: 'preview' })); // Reddit's says the installed app's, `0.0.100`
      });
      // the day's course, as a post made today would carry it (reddit/app/src/server/routes/day.ts): this machine's
      // clock stands in for Reddit's server
      server.middlewares.use('/api/day', (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        void (async () => {
          const daily = dailyAt(new Date());
          const { runs, deps } = await previewRuns();
          res.end(JSON.stringify({ daily, run: await runs.dayRun(deps, daily.day, daily.pasture, ASKER) }));
        })();
      });
      // the day's board (plan M6), by the server's own rules (reddit/app/src/server/core/board.ts) over the same store
      // a board's run, to watch it (plan S2), by the server's own rules: the longer path first, as below
      server.middlewares.use('/api/board/run', (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        void (async () => {
          const { runs, deps } = await previewRuns();
          const asked = new URL(req.url ?? '/', 'http://x').searchParams;
          res.end(JSON.stringify({ log: await runs.dayBoardRun(deps.store, dailyAt(new Date()).day, ASKER, Number(asked.get('rank')), asked.get('name')) }));
        })().catch((error: unknown) => {
          res.statusCode = 500;
          res.end(JSON.stringify({ log: null, message: String(error) }));
        });
      });
      server.middlewares.use('/api/board', (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        void (async () => {
          const daily = dailyAt(new Date());
          const { runs, deps } = await previewRuns();
          res.end(JSON.stringify({ board: await runs.boardOf(deps.store, daily.day, ASKER, runs.titlesOf(daily.day, daily.pasture), runs.topAsked(new URL(req.url ?? '/', 'http://x').searchParams.get('top'))) }));
        })().catch((error: unknown) => {
          res.statusCode = 500;
          res.end(JSON.stringify({ board: null, message: String(error) }));
        });
      });
      // the player's streak (plan M11), by the server's own rules (reddit/app/src/server/core/streak.ts) over the same store
      server.middlewares.use('/api/streak', (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        void (async () => {
          if (LOGGED_OUT) return res.end(JSON.stringify({ streak: null }));
          const { runs, deps } = await previewRuns();
          const newest = await runs.newestDay(deps.store, dailyAt(new Date()).day);
          res.end(JSON.stringify({ streak: await runs.streakOf(deps.store, PREVIEW_USER.userId, newest) }));
        })().catch((error: unknown) => {
          res.statusCode = 500;
          res.end(JSON.stringify({ streak: null, message: String(error) }));
        });
      });
      // the settings and "seen it" flags kept for the player (plan M15), by the server's own rules
      // (reddit/app/src/server/core/settings.ts) over a store in memory: GET answers them, POST keeps them
      let kept: ReturnType<Runs['memorySettings']> | null = null;
      server.middlewares.use('/api/settings', (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        void (async () => {
          if (LOGGED_OUT) return res.end(JSON.stringify(req.method === 'POST' ? { ok: false, reason: 'logged-out' } : { settings: null }));
          const { runs } = await previewRuns();
          kept ??= runs.memorySettings();
          if (req.method !== 'POST') return res.end(JSON.stringify({ settings: await runs.savedOf(kept, PREVIEW_USER.userId) }));
          let text = '';
          for await (const chunk of req) text += (chunk as Buffer).toString('utf8');
          let body: unknown = null;
          try {
            body = JSON.parse(text);
          } catch {
            /* not JSON: the rules say so */
          }
          const answer = await runs.saveSettings(kept, PREVIEW_USER.userId, body);
          console.info(`[preview] settings: ${answer.ok ? `${answer.saved} kept, of ${Object.keys((body as { settings: object }).settings).join(', ')}` : `not kept: ${answer.reason}`}`);
          res.statusCode = answer.ok ? 200 : 400;
          res.end(JSON.stringify(answer));
        })().catch((error: unknown) => {
          res.statusCode = 500;
          res.end(JSON.stringify({ settings: null, ok: false, reason: 'error', message: String(error) }));
        });
      });
      // join the community (plan M13), by the server's own rules (reddit/app/src/server/core/join.ts) over a store in
      // memory: GET says whether it is offered, POST joins (there is no Reddit: the subscribe is a line here)
      let joined: ReturnType<Runs['memoryJoin']> | null = null;
      server.middlewares.use('/api/subscribe', (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        void (async () => {
          const { runs } = await previewRuns();
          joined ??= runs.memoryJoin();
          if (req.method !== 'POST') return res.end(JSON.stringify({ offer: await runs.mayJoin(joined, ASKER) }));
          const answer = await runs.join(joined, ASKER, () => (process.env.ODHD_JOIN === 'fail' ? Promise.reject(new Error('ODHD_JOIN=fail')) : Promise.resolve()));
          console.info(`[preview] join: ${answer.ok ? 'joined, and remembered' : `not joined: ${answer.reason}`}`);
          res.end(JSON.stringify(answer));
        })().catch((error: unknown) => {
          res.statusCode = 500;
          res.end(JSON.stringify({ offer: false, ok: false, reason: 'error', message: String(error) }));
        });
      });
      // the day's scored run (plan M5): the server's own rules (reddit/app/src/server/core/runs.ts) over a store in
      // memory, for one made-up player who is on the allow-list. Stopping the preview forgets every run.
      const json = (res: ServerResponse, body: unknown): void => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify(body));
      };
      const posted = (req: IncomingMessage): Promise<{ day?: unknown; game?: unknown; log?: unknown; username?: unknown }> =>
        new Promise((done) => {
          let text = '';
          req.on('data', (chunk: Buffer) => (text += chunk.toString('utf8')));
          req.on('end', () => {
            try {
              done((JSON.parse(text) ?? {}) as { day?: unknown });
            } catch {
              done({});
            }
          });
        });
      const route = (path: string, answer: (body: Awaited<ReturnType<typeof posted>>, daily: ReturnType<typeof dailyAt>, r: Awaited<ReturnType<typeof previewRuns>>) => Promise<unknown>): void => {
        server.middlewares.use(path, (req, res) => {
          void (async () => {
            const body = await posted(req);
            // nobody is logged in (`ODHD_LOGGED_OUT=yes`): every one of them is refused, as on Reddit (routes/run.ts)
            if (LOGGED_OUT) return json(res, { ok: false, scored: false, reason: 'logged-out', message: 'not logged in' });
            const daily = dailyAt(new Date());
            json(res, await answer(body, daily, await previewRuns()));
          })().catch((error: unknown) => {
            res.statusCode = 500;
            json(res, { ok: false, scored: false, reason: 'error', message: String(error) });
          });
        });
      };
      route('/api/start', (body, daily, { runs, deps }) => (body.day === daily.day ? runs.startRun(deps, daily.day, PREVIEW_USER.userId, PREVIEW_USER.username) : Promise.resolve({ scored: false, reason: 'day' })));
      route('/api/checkpoint', (body, daily, { runs, deps }) => (body.day === daily.day ? runs.checkpointRun(deps, daily.day, daily.pasture, PREVIEW_USER.userId, body.log) : Promise.resolve({ ok: false, reason: 'day' })));
      route('/api/run', (body, daily, { runs, deps }) => (body.day === daily.day ? runs.finishRun(deps, daily.day, daily.pasture, PREVIEW_USER.userId, body.log) : Promise.resolve({ scored: false, reason: 'day' })));
      route('/api/verify', (body, _daily, { runs, deps }) => runs.verifyOnRequest(deps, PREVIEW_USER.username, PREVIEW_USER, body.day, body.username));
      // the library's boards (plan M21), by the server's own rules (reddit/app/src/server/core/library.ts) over the
      // same store: one scored run a day on each recorded game, the last one kept. The longer paths first: a path
      // here also answers every path under it
      route('/api/library/start', (body, _daily, { runs, lib }) => runs.libStart(lib, body.game, PREVIEW_USER.userId, PREVIEW_USER.username));
      route('/api/library/checkpoint', (body, _daily, { runs, lib }) => runs.libCheckpoint(lib, body.game, PREVIEW_USER.userId, body.log));
      route('/api/library/run', (body, _daily, { runs, lib }) => runs.libFinish(lib, body.game, PREVIEW_USER.userId, body.log));
      server.middlewares.use('/api/library/board/run', (req, res) => {
        void (async () => {
          const { runs, lib } = await previewRuns();
          const asked = new URL(req.url ?? '/', 'http://x').searchParams;
          json(res, { log: await runs.libBoardRun(lib, asked.get('game'), Number(asked.get('rank')), asked.get('name')) });
        })().catch((error: unknown) => {
          res.statusCode = 500;
          json(res, { log: null, message: String(error) });
        });
      });
      server.middlewares.use('/api/library/board', (req, res) => {
        void (async () => {
          const { runs, lib } = await previewRuns();
          const asked = new URL(req.url ?? '/', 'http://x').searchParams;
          json(res, { board: await runs.libBoard(lib, asked.get('game'), ASKER, asked.get('top') ? runs.topAsked(asked.get('top')) : undefined) });
        })().catch((error: unknown) => {
          res.statusCode = 500;
          json(res, { board: null, message: String(error) });
        });
      });
      server.middlewares.use('/api/library', (req, res) => {
        void (async () => {
          const { runs, lib } = await previewRuns();
          json(res, { standings: await runs.libStandings(lib, ASKER, new URL(req.url ?? '/', 'http://x').searchParams.get('fresh') === '1') });
        })().catch((error: unknown) => {
          res.statusCode = 500;
          json(res, { standings: null, message: String(error) });
        });
      });
    },
  };
}

export default defineConfig(() => {
  return {
    // Relative URLs: the build runs from any sub-path (itch.io iframes, Pages previews, file
    // servers) without a rebuild.
    base: './',
    define: { __GAME_AUDIO_FILES__: JSON.stringify(gameAudioFiles()) },
    // protoAudio(): the prototype's sound files at audio-proto/ (dev: served; build: copied).
    plugins: [decoders(), protoAudio(), proto2d(), notices(), previewApi()],
    build: {
      target: 'es2022',
      // Bundled JS/CSS go to dist/bundle/, so they never mix with public/assets/ (dist/assets/).
      assetsDir: 'bundle',
      // Rapier's wasm is inlined as base64 (rapier3d-compat): its chunk is big by design.
      chunkSizeWarningLimit: 5120,
      rolldownOptions: {
        output: {
          // Engine libraries in their own chunks: they change rarely, so players' caches keep
          // them across game updates, and budgets show what the game code itself costs.
          codeSplitting: {
            groups: [
              { name: 'rapier', test: /node_modules[\\/].*@dimforge[\\/]/ },
              { name: 'spark', test: /node_modules[\\/].*@sparkjsdev[\\/]/ },
              { name: 'three', test: /node_modules[\\/].*three[\\/]/ },
            ],
          },
        },
      },
    },
    test: {
      environment: 'node',
      include: ['src/**/*.test.ts', 'tests/**/*.test.ts', 'scripts/**/*.test.mjs'],
    },
  };
});
