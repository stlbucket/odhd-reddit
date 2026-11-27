// Proves the server replays a run as the game played it (reddit/docs/plan.md, M4). Run: npm run test:replay, after
// npm run build.
//
// The built server (dist/server/index.cjs) cannot answer a request outside Reddit: Devvit's createServer needs
// Reddit's own headers. So this bundles the replay route alone, the way the server bundle is built (one minified
// CommonJS file for Node, everything inlined), and posts the game's two recorded runs to it in-process:
//   1. the server bundle holds nothing from the browser, and its size is printed
//   2. both runs of src/game/runlog.fixture.json replay to their claimed scores and their fingerprints
//   3. what the route refuses is refused: another simVersion, fresh: false, tuned: true, too many ticks, not a log
//   4. Spike B (throwaway, issue #44): a run played live, watched as the page watches it, goes through Reddit's host
//      function (src/host/spike-replay.ts) to the route and comes back a match; with one input altered, or a wrong
//      fingerprint, a mismatch; and the route's log line says all of it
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
console.log(`refused: ${refusals.map(([reason]) => reason).join(', ')}`);

// 4. Spike B: the game's side (its own bundle: another copy of the sim, as the phone has) through the host's sender.
const gameOut = resolve(app, 'dist/test-game');
await build({
  root: app,
  configFile: false,
  logLevel: 'warn',
  ssr: { noExternal: true },
  build: {
    ssr: true,
    outDir: gameOut,
    emptyOutDir: true,
    minify: false,
    rollupOptions: {
      input: {
        host: resolve(app, 'src/host/spike-replay.ts'),
        watcher: resolve(app, '../../src/ui/spike-replay.ts'),
        session: resolve(app, '../../src/game/session.ts'),
      },
      output: {
        format: 'cjs',
        entryFileNames: '[name].cjs',
        chunkFileNames: '[name]-[hash].cjs',
      },
    },
  },
});
const load = (name) =>
  createRequire(import.meta.url)(resolve(gameOut, `${name}.cjs`));
const { sendRun, readout, SPIKE_URL } = load('host');
const { SpikeReplay } = load('watcher');
const { Session } = load('session');

const lines = [];
console.info = (line) => lines.push(String(line));
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) test';
// what the page's fetch does, landing on the route as Reddit's server mounts it (/api/spike)
const fetcher = async (url, init) => {
  assert.equal(url, '/api/spike/replay');
  assert.equal(url, SPIKE_URL);
  return spike.fetch(
    new Request(`http://localhost${url.replace('/api/spike', '')}`, {
      ...init,
      headers: { ...init.headers, 'user-agent': UA },
    })
  );
};

// the demo handler plays Competition to its end on the upright field, in frames of 0 to 3 ticks
const session = new Session('competition', 7, true);
const ended = [];
let replayHere;
const watcher = new SpikeReplay(session, (run, here) => {
  ended.push(run);
  replayHere = here;
});
session.setDemo(true);
for (let f = 0; f < 40_000 && !ended.length; f++) {
  session.runTicks([1, 0, 2, 1, 3, 0, 1][f % 7]);
  watcher.frame();
}
assert.equal(ended.length, 1, 'the run did not end');
const run = ended[0];
assert.equal(run.skipped, null);
assert.ok(run.log.claimed.finished);
assert.ok(run.checkpoints.length > 30, 'no checkpoints were taken');

lines.length = 0;
const match = await sendRun(run, fetcher);
assert.equal(match.kind, 'replayed', JSON.stringify(match));
assert.equal(match.answer.same, true, JSON.stringify(match.answer));
assert.equal(match.answer.matches, true);
assert.equal(match.answer.fingerprintMatches, true);
assert.equal(match.answer.fingerprint, run.fingerprint);
assert.deepEqual(match.answer.checkpoints, {
  sent: run.checkpoints.length,
  same: run.checkpoints.length,
  lastSame: run.checkpoints.at(-1)[0],
  firstDiff: null,
});
assert.deepEqual(match.answer.mathsDiffer, []);
assert.deepEqual(match.answer.engineMathsDiffer, []);
assert.equal(match.answer.gaveUp, false);
assert.equal(match.answer.sheep, 8);
assert.equal(readout(run, match).lines[0], 'Spike B: MATCH');
assert.equal(replayHere().same, true, 'the game does not replay its own run');
const line = lines.find((l) => l.startsWith('[replay] competition seed 7 '));
assert.ok(line, `no [replay] line: ${lines.join(' / ')}`);
for (const part of [
  `sheep 8 ticks ${run.log.ticks} inputs ${run.log.inputs.length}`,
  `claimed ${run.log.claimed.score}, replayed ${run.log.claimed.score}, match`,
  `fingerprint claimed ${run.fingerprint}, replayed ${run.fingerprint}, match`,
  `checkpoints ${run.checkpoints.length} of ${run.checkpoints.length} same`,
  'SAME',
  'sim maths alike; engine maths alike',
  ' ms a tick; ',
  `ua "${UA}"`,
]) {
  assert.ok(line.includes(part), `the log line lacks "${part}": ${line}`);
}

// one input altered: the scores may or may not move, the fingerprint must
const at = run.log.inputs.findIndex((i) => i[0] > 300 && i[1] === 'cmd');
const altered = structuredClone(run);
altered.log.inputs[at] = [
  altered.log.inputs[at][0],
  'cmd',
  altered.log.inputs[at][2] === 'lie_down' ? 'walk_on' : 'lie_down',
];
lines.length = 0;
const differs = await sendRun(altered, fetcher);
assert.equal(differs.kind, 'replayed');
assert.equal(differs.answer.same, false, 'an altered input went unnoticed');
assert.equal(differs.answer.fingerprintMatches, false);
assert.ok(differs.answer.checkpoints.firstDiff > altered.log.inputs[at][0]);
assert.equal(readout(altered, differs).lines[0], 'Spike B: MISMATCH');
assert.ok(lines.some((l) => l.includes('MISMATCH') && l.includes('DIFFERENT')));

// a wrong fingerprint on an honest log: the score matches, the verdict is still a mismatch
const wrong = await sendRun({ ...run, fingerprint: 'deadbeef' }, fetcher);
assert.equal(wrong.answer.matches, true);
assert.equal(wrong.answer.fingerprintMatches, false);
assert.equal(wrong.answer.same, false);
assert.equal(readout(run, wrong).lines[0], 'Spike B: MISMATCH');

// a run the game marks as not to be sent is not posted; one the server refuses says why
let calls = 0;
const counting = (url, init) => (calls++, fetcher(url, init));
assert.deepEqual(await sendRun({ ...run, skipped: 'not-fresh' }, counting), {
  kind: 'skipped',
  why: 'not-fresh',
});
assert.equal(calls, 0);
const refusedRun = await sendRun(
  { ...run, log: { ...run.log, simVersion: run.log.simVersion + 1 } },
  counting
);
assert.equal(refusedRun.kind, 'refused');
assert.equal(refusedRun.reason, 'version');
console.info = info;
console.log(
  `spike B: a live ${run.log.mode} run of ${run.log.ticks} ticks sent through the host: match (score ${match.answer.replayed.score}, fingerprint ${match.answer.fingerprint}, ${run.checkpoints.length} checkpoints, ${match.answer.ms} ms); altered input: mismatch, parted by tick ${differs.answer.checkpoints.firstDiff} (altered at ${altered.log.inputs[at][0]}); wrong fingerprint: mismatch`
);

// 5. The day (M1): the server's bundle answers /api/day and writes the day's meta, and the day code, bundled as the
// server is, gives a post the course the game's own src/game/daily.ts names for that UTC day.
for (const mark of ['/day', ':meta', 'pasture.sheep', 'odhd-daily:']) {
  assert.ok(serverCode.includes(mark), `the server bundle lacks the day: ${mark}`);
}
const dayOut = resolve(app, 'dist/test-day');
await build({
  root: app,
  configFile: false,
  logLevel: 'warn',
  ssr: { noExternal: true },
  build: {
    ssr: true,
    outDir: dayOut,
    emptyOutDir: true,
    minify: true,
    rollupOptions: {
      input: resolve(app, 'src/server/core/day.ts'),
      output: { format: 'cjs', entryFileNames: 'day.cjs' },
    },
  },
});
const { postDataAt, dayMeta, dayMetaKey, dayAnswer } = createRequire(
  import.meta.url
)(resolve(dayOut, 'day.cjs'));
const day4 = postDataAt(new Date('2026-11-30T13:00:00Z'));
assert.deepEqual(day4, { day: 4, pasture: { seed: 686477660, sheep: 80 } });
assert.equal(postDataAt(new Date('2026-11-27T00:00:00Z')).day, 1);
assert.equal(dayMetaKey(4), 'day:4:meta');
assert.deepEqual(dayMeta(day4, 't3_abc'), {
  postId: 't3_abc',
  date: '2026-11-30',
  simVersion: String(fixture.simVersion),
  'pasture.seed': '686477660',
  'pasture.sheep': '80',
});
assert.deepEqual(dayAnswer(JSON.parse(JSON.stringify(day4))), { daily: day4 });
assert.deepEqual(dayAnswer(undefined), { daily: null });
console.log(
  `the day: a post of 30 Nov 2026 carries day ${day4.day}, pasture seed ${day4.pasture.seed}, ${day4.pasture.sheep} sheep; a post with no data answers no daily`
);
console.log('replay check passed');
