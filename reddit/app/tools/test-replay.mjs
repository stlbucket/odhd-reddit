// Proves the server replays a run as the game played it (reddit/docs/plan.md, M4). Run: npm run test:replay, after
// npm run build.
//
// The built server (dist/server/index.cjs) cannot answer a request outside Reddit: Devvit's createServer needs
// Reddit's own headers. So this bundles the replay route alone, the way the server bundle is built (one minified
// CommonJS file for Node, everything inlined), and posts the game's two recorded runs to it in-process:
//   1. the server bundle holds nothing from the browser, and its size is printed
//   2. both runs of src/game/runlog.fixture.json replay to their claimed scores and their fingerprints
//   3. what the route refuses is refused: another simVersion, fresh: false, tuned: true, too many ticks, not a log
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const app = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const fixture = JSON.parse(
  readFileSync(resolve(app, '../../src/game/runlog.fixture.json'), 'utf8')
);

// 1. The real server bundle.
const serverBundle = resolve(app, 'dist/server/index.cjs');
let serverCode;
try {
  serverCode = readFileSync(serverBundle, 'utf8');
} catch {
  throw new Error(
    `no server bundle at ${serverBundle}: run 'npm run build' first`
  );
}
assert.ok(
  serverCode.includes('/replay'),
  'the server bundle has no replay route'
);
assert.ok(
  serverCode.includes('[replay]'),
  'the server bundle does not hold the replay code'
);
for (const mark of [
  'WebGLRenderer',
  'BufferGeometry',
  'GLTFLoader',
  'createElement(',
  'querySelector(',
  'requestAnimationFrame(',
]) {
  assert.ok(
    !serverCode.includes(mark),
    `the server bundle holds browser code: ${mark}`
  );
}
console.log(
  `server bundle: ${statSync(serverBundle).size.toLocaleString('en')} bytes, no three.js and no DOM calls`
);

// 2. The route, bundled as the server is.
const out = resolve(app, 'dist/test');
await build({
  root: app,
  configFile: false,
  logLevel: 'warn',
  ssr: { noExternal: true },
  build: {
    ssr: true,
    outDir: out,
    emptyOutDir: true,
    minify: true,
    rollupOptions: {
      input: resolve(app, 'src/server/routes/replay.ts'),
      output: { format: 'cjs', entryFileNames: 'replay.cjs' },
    },
  },
});
const info = console.info;
console.info = () => {}; // the route's own log lines, and the sim's line at import
const { spike, MAX_REPLAY_TICKS } = createRequire(import.meta.url)(
  resolve(out, 'replay.cjs')
);

const post = async (body) => {
  const res = await spike.fetch(
    new Request('http://localhost/replay', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    })
  );
  return { status: res.status, json: await res.json() };
};

assert.equal(fixture.runs.length, 2);
for (const { log, fingerprint } of fixture.runs) {
  const name = `${log.mode} seed ${log.seed}`;
  let best = Infinity;
  let last;
  for (let i = 0; i < 3; i++) {
    last = await post(log);
    assert.equal(
      last.status,
      200,
      `${name}: HTTP ${last.status} ${JSON.stringify(last.json)}`
    );
    best = Math.min(best, last.json.ms);
  }
  const r = last.json;
  assert.equal(r.ok, true);
  assert.equal(r.simVersion, fixture.simVersion);
  assert.deepEqual(r.claimed, log.claimed);
  assert.deepEqual(
    r.replayed,
    log.claimed,
    `${name}: the replay reached another result`
  );
  assert.equal(r.matches, true);
  assert.equal(
    r.fingerprint,
    fingerprint,
    `${name}: the replay ended somewhere else`
  );
  console.log(
    `${name}: ${log.ticks} ticks, score ${r.replayed.score}, fingerprint ${r.fingerprint}, ${best} ms (${(best / log.ticks).toFixed(3)} ms a tick, best of 3)`
  );
}

// 3. Refusals.
const good = fixture.runs[0].log;
const refusals = [
  ['version', { ...good, simVersion: good.simVersion + 1 }],
  ['not-fresh', { ...good, fresh: false }],
  ['tuned', { ...good, tuned: true }],
  ['mode', { ...good, mode: 'nonesuch' }],
  ['too-long', { ...good, ticks: MAX_REPLAY_TICKS + 1 }],
  ['bad-log', { ...good, ticks: 1.5 }],
  ['bad-log', { hello: 'sheep' }],
  ['bad-log', 'not json'],
];
for (const [reason, body] of refusals) {
  const began = performance.now();
  const r = await post(body);
  assert.equal(r.status, 400, `${reason}: HTTP ${r.status}`);
  assert.equal(r.json.ok, false);
  assert.equal(r.json.reason, reason);
  assert.ok(
    performance.now() - began < 100,
    `${reason}: refused only after replaying`
  );
}
assert.equal(
  (await post({ ...good, ticks: MAX_REPLAY_TICKS, inputs: [] })).status,
  200,
  'a log at the limit is replayed'
);
console.info = info;
console.log(`refused: ${refusals.map(([reason]) => reason).join(', ')}`);
console.log('replay check passed');
