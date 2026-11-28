// Proves the board page is small (reddit/docs/plan.md, "the board page": a page of its own, no game code). Run: npm
// run test:leaderboard, after npm run build. It reads the built `leaderboard` entry point, dist/client/leaderboard.html,
// and every script and style it loads: none of the game's code or three.js is in them, and together they are a few
// kB. What the page says is proven in the game repo's tests/reddit-board-page.test.ts.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = resolve(dirname(fileURLToPath(import.meta.url)), '..');
/** Everything the page loads, in bytes, must stay under this (the splash's own budget: most of it is Devvit's client). */
const BUDGET = 40_000;

const config = JSON.parse(readFileSync(resolve(app, 'devvit.json'), 'utf8'));
assert.deepEqual(config.post.entrypoints.leaderboard, { entry: 'leaderboard.html' });
// the splash opens it by that name
assert.ok(readFileSync(resolve(app, 'src/client/splash.ts'), 'utf8').includes("requestExpandedMode(event, 'leaderboard')"));

const html = readFileSync(resolve(app, 'dist/client/leaderboard.html'), 'utf8');
for (const id of ['day', 'board-head', 'board-rows', 'board-note', 'board-you'])
  assert.ok(html.includes(`id="${id}"`), `leaderboard.html has no #${id}`);
assert.ok(html.includes('A Flock to Talk About'));

const files = [...html.matchAll(/(?:src|href)="\/?([^"]+\.(?:js|css))"/g)].map((m) => m[1]);
assert.ok(files.some((f) => f.endsWith('.js')) && files.some((f) => f.endsWith('.css')), 'leaderboard.html loads a script and a style');
const seen = new Set();
let bytes = Buffer.byteLength(html);
let asks = false;
const read = (file) => {
  if (seen.has(file)) return;
  seen.add(file);
  const code = readFileSync(resolve(app, 'dist/client', file), 'utf8');
  bytes += Buffer.byteLength(code);
  if (code.includes('/api/board?top=25')) asks = true;
  for (const mark of ['WebGLRenderer', 'THREE', 'three.module', 'rapier', 'SIM_VERSION', 'replayRun', './game/index.html'])
    assert.ok(!code.includes(mark), `${file} carries ${mark}: the board page loads no game code`);
  // what it imports in turn
  for (const m of code.matchAll(/from\s*"\.\/([^"]+\.js)"|import\s*"\.\/([^"]+\.js)"/g)) read(m[1] ?? m[2]);
};
files.forEach(read);
assert.ok(asks, 'the board page asks /api/board?top=25');
assert.ok(bytes < BUDGET, `the board page loads ${bytes} bytes, over ${BUDGET}`);
console.log(`board page: ${[...seen].join(', ')} and leaderboard.html, ${bytes} bytes in all; no three.js, no game code`);
