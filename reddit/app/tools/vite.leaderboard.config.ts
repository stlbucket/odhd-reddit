import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// Builds src/client/leaderboard-preview.ts (the board page as `pnpm reddit:preview` shows it: plan "the board page") to one plain script,
// public/game/leaderboard-preview.js. Run by tools/copy-game.sh, which puts leaderboard.html and leaderboard.css beside it. It is for
// the local preview; in an upload the three files ride along in public/game/ (a few kB) and nothing links to them.
const app = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export default defineConfig({
  root: app,
  publicDir: false,
  build: {
    outDir: resolve(app, 'public/game'),
    emptyOutDir: false,
    target: 'es2022',
    lib: { entry: resolve(app, 'src/client/leaderboard-preview.ts'), formats: ['iife'], name: 'sheepBoardPagePreview', fileName: () => 'leaderboard-preview.js' },
  },
});
