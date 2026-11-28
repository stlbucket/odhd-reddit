import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// Builds src/client/splash-preview.ts (the splash as `pnpm reddit:preview` shows it: plan M8) to one plain script,
// public/game/splash-preview.js. Run by tools/copy-game.sh, which puts splash.html and splash.css beside it. It is for
// the local preview; in an upload the three files ride along in public/game/ (a few kB) and nothing links to them.
const app = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export default defineConfig({
  root: app,
  publicDir: false,
  build: {
    outDir: resolve(app, 'public/game'),
    emptyOutDir: false,
    target: 'es2022',
    lib: { entry: resolve(app, 'src/client/splash-preview.ts'), formats: ['iife'], name: 'sheepSplashPreview', fileName: () => 'splash-preview.js' },
  },
});
