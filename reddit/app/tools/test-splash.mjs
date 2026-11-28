// Proves the splash is small (reddit/docs/plan.md, M8: no three.js, under a second). Run: npm run test:splash, after
// npm run build. It reads the built `default` entry point, dist/client/splash.html, and every script and style it
// loads: none of the game's code or three.js is in them, and together they are a few kB. What the splash says is
// proven in the game repo's tests/reddit-splash.test.ts.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = resolve(dirname(fileURLToPath(import.meta.url)), '..');
/** Everything the splash loads, in bytes, must stay under this. It is about 15 kB, most of it Devvit's client. */
const BUDGET = 40_000;

const config = JSON.parse(readFileSync(resolve(app, 'devvit.json'), 'utf8'));
assert.deepEqual(config.post.entrypoints.default, { inline: true, height: 'tall', entry: 'splash.html' });

const html = readFileSync(resolve(app, 'dist/client/splash.html'), 'utf8');
for (const id of ['day', 'result', 'play-button', 'login', 'streak', 'board', 'board-head', 'board-open', 'board-rows', 'by'])
  assert.ok(html.includes(`id="${id}"`), `splash.html has no #${id}`);
assert.ok(html.includes('A Flock to Talk About') && html.includes('by Function Bucket'));

const files = [...html.matchAll(/(?:src|href)="\/?([^"]+\.(?:js|css))"/g)].map((m) => m[1]);
assert.ok(files.some((f) => f.endsWith('.js')) && files.some((f) => f.endsWith('.css')), 'splash.html loads a script and a style');
const seen = new Set();
let bytes = Buffer.byteLength(html);
const read = (file) => {
  if (seen.has(file)) return;
  seen.add(file);
  const code = readFileSync(resolve(app, 'dist/client', file), 'utf8');
  bytes += Buffer.byteLength(code);
  for (const mark of ['WebGLRenderer', 'THREE', 'three.module', 'rapier', 'SIM_VERSION', 'replayRun', './game/index.html'])
    assert.ok(!code.includes(mark), `${file} carries ${mark}: the splash loads no game code`);
  // what it imports in turn
  for (const m of code.matchAll(/from\s*"\.\/([^"]+\.js)"|import\s*"\.\/([^"]+\.js)"/g)) read(m[1] ?? m[2]);
};
files.forEach(read);
assert.ok(bytes < BUDGET, `the splash loads ${bytes} bytes, over ${BUDGET}`);
console.log(`splash: ${[...seen].join(', ')} and splash.html, ${bytes} bytes in all; no three.js, no game code`);
