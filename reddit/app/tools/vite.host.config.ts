import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// Builds src/host/host.ts (what Reddit tells the game: the game's src/ui/host.ts) to one plain script,
// public/game/host.js. Run by tools/copy-game.sh after it has copied the game's build there, so nothing is emptied.
const app = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export default defineConfig({
  root: app,
  publicDir: false,
  // Devvit's login prompt (src/host/login.ts, plan M14; src/host/devvit-client.d.ts says why by this name). The one
  // file of `@devvit/client`, by its path: the package's own entry (`@devvit/web/client`) brings 170 kB of payments,
  // realtime and forms into a script that runs ahead of the game, and its `exports` name no smaller one.
  resolve: { alias: { 'virtual:devvit-client': resolve(app, 'node_modules/@devvit/client/effects/login-prompt.js') } },
  build: {
    outDir: resolve(app, 'public/game'),
    emptyOutDir: false,
    target: 'es2022',
    lib: { entry: resolve(app, 'src/host/host.ts'), formats: ['iife'], name: 'sheepHostScript', fileName: () => 'host.js' },
  },
});
