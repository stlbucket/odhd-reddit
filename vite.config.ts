/// <reference types="vitest/config" />
import { cpSync, createReadStream, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, normalize, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { dailyAt } from './src/game/daily';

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
 * Only `vite preview` has it: never the dev server, never a build.
 */
export function previewApi(): Plugin {
  return {
    name: 'sheep-preview-api',
    configurePreviewServer(server) {
      server.middlewares.use('/api/diagnostics/allowed', (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify({ allowed: process.env.ODHD_DIAGNOSTICS !== 'no' }));
      });
      // the day's course, as a post made today would carry it (reddit/app/src/server/routes/day.ts): this machine's
      // clock stands in for Reddit's server
      server.middlewares.use('/api/day', (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify({ daily: dailyAt(new Date()) }));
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
    plugins: [decoders(), protoAudio(), previewApi()],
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
