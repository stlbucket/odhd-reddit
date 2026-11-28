// Proves the server replays a run as the game played it (reddit/docs/plan.md, M4) and keeps the day's scored run by
// its rules (M5). Run: npm run test:replay, after npm run build.
//
// The built server (dist/server/index.cjs) cannot answer a request outside Reddit: Devvit's createServer needs
// Reddit's own headers. So this bundles the server's own code that imports nothing from Devvit, the way the server
// bundle is built (minified CommonJS for Node, everything inlined), and runs it in-process:
//   1. the server bundle holds nothing from the browser and nothing of the spike, has M5's routes, and its size is printed
//   2. both runs of src/game/runlog.fixture.json replay to their claimed scores and their fingerprints
//   3. what a replay refuses is refused (another simVersion, fresh: false, tuned: true, no such game), and what the
//      run check refuses is refused before any replay
//   4. M5: a run played live, watched as the page watches it (src/ui/day-run.ts), goes through Reddit's host functions
//      (src/host/run.ts) to the server's rules over a store in memory: started once, checkpointed, listed on bounds,
//      asked to be replayed as a leader, and verified by the replay; an invented score is replaced by the replay's own
//   5. the day (M1)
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
const devvit = JSON.parse(readFileSync(resolve(app, 'devvit.json'), 'utf8'));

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
for (const mark of ['/start', '/checkpoint', '/run', '/verify', '/board', '/streak', '[board]', '[streak]', 'streak:pasture:', '[verify]', ':run:', ':board', '/library/start', '/library/board', '[library]', 'lib:v']) {
  assert.ok(serverCode.includes(mark), `the server bundle lacks ${mark}`);
}
for (const mark of ['/spike', 'Spike B', 'engineMaths']) {
  assert.ok(!serverCode.includes(mark), `the spike is still in the server bundle: ${mark}`);
}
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
assert.deepEqual(
  devvit.scheduler.tasks.verify,
  { endpoint: '/internal/scheduler/verify' },
  'devvit.json does not declare the one-off verify task'
);
console.log(
  `server bundle: ${statSync(serverBundle).size.toLocaleString('en')} bytes, no three.js, no DOM calls, no spike`
);

// 2. The server's own code, bundled as the server is.
const bundle = async (dir, input, minify = true) => {
  const outDir = resolve(app, dir);
  await build({
    root: app,
    configFile: false,
    logLevel: 'warn',
    ssr: { noExternal: true },
    build: {
      ssr: true,
      outDir,
      emptyOutDir: true,
      minify,
      rollupOptions: {
        input,
        output: {
          format: 'cjs',
          entryFileNames: '[name].cjs',
          chunkFileNames: '[name]-[hash].cjs',
        },
      },
    },
  });
  return (name) =>
    createRequire(import.meta.url)(resolve(outDir, `${name}.cjs`));
};
const info = console.info;
const warn = console.warn;
console.info = () => {}; // the server's own log lines, and the sim's line at import
const core = await bundle('dist/test', {
  runs: resolve(app, 'src/server/core/runs.ts'),
  check: resolve(app, 'src/server/core/run-check.ts'),
  sim: resolve(app, 'src/server/core/sim.ts'),
});
const runs = core('runs');
const { checkRun } = core('check');
const { replayFingerprint, MAX_RUN_TICKS } = core('sim');

assert.equal(fixture.runs.length, 2);
for (const { log, fingerprint } of fixture.runs) {
  const name = `${log.mode} seed ${log.seed}`;
  let best = Infinity;
  let last;
  for (let i = 0; i < 3; i++) {
    last = runs.replayWithin(log, runs.REPLAY_BUDGET_MS);
    assert.ok(last.replay?.ok, `${name}: ${JSON.stringify(last.replay)}`);
    best = Math.min(best, last.ms);
  }
  const r = last.replay;
  assert.deepEqual(
    r.result,
    log.claimed,
    `${name}: the replay reached another result`
  );
  assert.equal(r.matches, true);
  assert.equal(last.ticksReplayed, log.ticks);
  assert.equal(
    replayFingerprint(r),
    fingerprint,
    `${name}: the replay ended somewhere else`
  );
  console.log(
    `${name}: ${log.ticks} ticks, score ${r.result.score}, fingerprint ${fingerprint}, ${best} ms (${(best / log.ticks).toFixed(3)} ms a tick, best of 3)`
  );
}

// 3. Refusals: the replay's own, and the run check's (before any replay).
const good = fixture.runs[0].log;
for (const [reason, log] of [
  ['version', { ...good, simVersion: good.simVersion + 1 }],
  ['not-fresh', { ...good, fresh: false }],
  ['tuned', { ...good, tuned: true }],
  ['mode', { ...good, mode: 'nonesuch' }],
]) {
  const r = runs.replayWithin(log, runs.REPLAY_BUDGET_MS);
  assert.equal(r.replay.ok, false);
  assert.equal(r.replay.reason, reason);
  assert.equal(r.ticksReplayed, 0);
}
assert.equal(MAX_RUN_TICKS, 20_000);
assert.equal(runs.REPLAY_BUDGET_MS, 26_000);
assert.equal(runs.LEADERS, 10);
// (the fixture's Pasture run was the demo handler's: as a player's own, on the upright field)
const pasture = { ...fixture.runs[1].log, demo: false, upright: true };
const fixtureCourse = { seed: pasture.seed, sheep: pasture.sheep };
assert.equal(checkRun(pasture, fixtureCourse, false).ok, true);
assert.equal(checkRun(fixture.runs[1].log, fixtureCourse, false).reason, fixture.runs[1].log.demo ? 'demo' : 'course');
const checks = [
  ['version', { ...pasture, simVersion: pasture.simVersion + 1 }],
  ['course', { ...pasture, seed: pasture.seed + 1 }],
  ['course', good], // Competition is no daily
  ['too-long', { ...pasture, ticks: MAX_RUN_TICKS + 1 }],
  ['bad-log', { hello: 'sheep' }],
];
for (const [reason, log] of checks) {
  const began = performance.now();
  const r = checkRun(log, fixtureCourse, false);
  assert.equal(r.ok, false, `${reason}: taken`);
  assert.equal(r.reason, reason);
  assert.ok(performance.now() - began < 100, `${reason}: refused only after replaying`);
}
console.log(
  `refused: version, not-fresh, tuned, mode by the replay; ${checks.map(([reason]) => reason).join(', ')} by the run check`
);

// 4. M5: the game's side (its own bundle: another copy of the sim, as the phone has) through Reddit's host functions
// to the server's rules.
const game = await bundle(
  'dist/test-game',
  {
    host: resolve(app, 'src/host/run.ts'),
    watcher: resolve(app, '../../src/ui/day-run.ts'),
    session: resolve(app, '../../src/game/session.ts'),
    daily: resolve(app, '../../src/game/daily.ts'),
  },
  false
);
const hostFns = game('host');
const { DayRunSender } = game('watcher');
const { Session } = game('session');
const day = game('daily').dailyCourse(4);
const course = day.pasture;
const lines = [];
console.info = console.warn = (line) => lines.push(String(line));

const store = runs.memoryStore();
const asked = [];
const deps = {
  store,
  schedule: async (d, userId) => void asked.push([d, userId]),
  now: () => Date.now(),
};
const ME = { userId: 't2_me', username: 'Shep' };
// what the page's fetch does, landing where Reddit's routes hand over (src/server/routes/run.ts)
const posts = [];
const fetcher = async (url, init) => {
  const body = JSON.parse(init.body);
  posts.push(url);
  assert.equal(body.day, day.day);
  const answer =
    url === '/api/start'
      ? await runs.startRun(deps, day.day, ME.userId, ME.username)
      : url === '/api/checkpoint'
        ? await runs.checkpointRun(deps, day.day, course, ME.userId, body.log)
        : url === '/api/run'
          ? await runs.finishRun(deps, day.day, course, ME.userId, body.log)
          : await runs.verifyOnRequest(deps, 'shep', ME, body.day, body.username);
  return { ok: true, json: async () => answer };
};
const host = {
  runStart: (d) => hostFns.runStart(d, fetcher),
  runCheckpoint: (d, log) => hostFns.runCheckpoint(d, log, fetcher),
  runEnd: (d, log) => hostFns.runEnd(d, log, fetcher),
};
const settle = () => new Promise((done) => setTimeout(done, 20));

assert.deepEqual(await runs.dayRun(deps, day.day, course, ME.userId), {
  state: 'unused',
});
const session = new Session('pasture', course.seed, true, course.sheep);
session.issue('that_ll_do'); // the page's own, as the course is laid
const sender = new DayRunSender(session, host, () => day.day);
sender.frame();
const frames = (n) => {
  for (let f = 0; f < n; f++) {
    session.runTicks([1, 0, 2, 1, 3, 0, 1][f % 7]);
    sender.frame();
  }
};
frames(90);
assert.deepEqual(posts, [], 'something was sent before the first input');
const verbs = ['away', 'walk_on', 'come_by', 'lie_down', 'walk_on', 'away'];
for (const verb of verbs) {
  session.issue(verb);
  frames(140);
}
await settle();
session.finishRun();
sender.frame();
await settle();
const log = session.runLog();
assert.equal(posts[0], '/api/start');
assert.equal(posts.at(-1), '/api/run');
assert.equal(posts.filter((u) => u === '/api/start').length, 1);
const checkpoints = posts.filter((u) => u === '/api/checkpoint').length;
assert.equal(checkpoints, Math.floor((log.ticks - 1) / 300), 'not a checkpoint every 300 ticks');
const kept = JSON.parse(await store.get(runs.runKey(day.day, ME.userId)));
assert.equal(kept.state, 'finished');
assert.equal(kept.verified, false);
assert.deepEqual(kept.log, log);
assert.deepEqual(asked, [[day.day, ME.userId]], 'the leader was not asked to be replayed');
assert.ok(lines.some((l) => l.includes('listed on bounds, unverified')));
assert.deepEqual(await runs.dayRun(deps, day.day, course, ME.userId), {
  state: 'spent',
  score: log.claimed.score,
});
// the background job's replay, on the server's copy of the sim
const verdict = await runs.verifyRun(deps, day.day, ME.userId);
assert.equal(verdict.outcome, 'match', JSON.stringify(verdict));
assert.equal(verdict.verified, true);
assert.equal(verdict.replayed, log.claimed.score);
// `verify a run`, as the diagnostics popup asks
const again = await hostFns.verifyRun(day.day, '', fetcher);
assert.equal(again.ok && again.outcome, 'match');
assert.equal(again.username, 'Shep');
// the attempt is spent: a second start is practice, and nothing of it is kept
assert.equal(await hostFns.runStart(day.day, fetcher), false);
assert.deepEqual(await hostFns.runEnd(day.day, log, fetcher), {
  scored: false,
  reason: 'practice',
});

// an invented score on an honest log: listed on bounds, then replaced by the replay's own
const LIAR = 't2_liar';
await runs.startRun(deps, day.day, LIAR, 'Liar');
const placed = await runs.finishRun(deps, day.day, course, LIAR, {
  ...log,
  claimed: { ...log.claimed, score: log.claimed.score + 5_000_000 },
});
assert.deepEqual(placed, { scored: true, rank: 1, of: 2 });
const caught = await runs.verifyRun(deps, day.day, LIAR);
assert.equal(caught.outcome, 'mismatch');
assert.equal(caught.replayed, log.claimed.score);
assert.ok(lines.some((l) => l.startsWith('[verify]') && l.includes('MISMATCH')));
const top = await store.zRange(runs.boardKey(day.day), 0, -1, {
  by: 'rank',
  reverse: true,
});
assert.equal(Math.floor(top[0].score), log.claimed.score);
assert.equal(Math.floor(top[1].score), log.claimed.score);
console.info = info;
console.warn = warn;
console.log(
  `M5: a live pasture run of ${log.ticks} ticks, ${course.sheep} sheep, sent through the host: started once, ${checkpoints} checkpoints, listed on bounds, replayed as a leader: match (score ${verdict.replayed}, ${verdict.ms} ms); a second start: practice; an invented score: replaced by the replay's`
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
