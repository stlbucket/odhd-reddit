// Proves one post a day (reddit/docs/plan.md, M2). Run: npm run test:daily-post, after npm run build.
//
// Reddit and Redis cannot be reached outside Reddit, so src/server/core/daily-post.ts takes them as arguments. This
// bundles it the way the server is built and runs it against fakes:
//   1. devvit.json: the scheduler task, the menu item and the install trigger are declared, and each endpoint is in
//      the built server; nothing of the template (counter, example form) is left
//   2. the first asker of a day makes the post: its title, its data (the day's course), the meta, the pin
//   3. a second asker on the same day makes nothing, whoever asks
//   4. the next day gets its own post; yesterday's is unpinned
//   5. a post that is gone is replaced, on the same day's course; one that cannot be looked up is not
//   6. two askers at the same moment make one post; a failed post frees the day; a claim left behind is taken over
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const app = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// 1. What is declared, and that the server answers it.
const config = JSON.parse(readFileSync(resolve(app, 'devvit.json'), 'utf8'));
const serverCode = readFileSync(resolve(app, 'dist/server/index.cjs'), 'utf8');
assert.deepEqual(config.scheduler.tasks.daily, {
  endpoint: '/internal/scheduler/daily',
  cron: '0 13 * * *',
}); // (the other task, `verify`, is M5's: tools/test-replay.mjs)
assert.deepEqual(config.triggers, {
  onAppInstall: '/internal/triggers/on-app-install',
});
assert.equal(config.menu.items.length, 1);
assert.equal(config.menu.items[0].label, "Post today's now");
assert.equal(config.menu.items[0].endpoint, '/internal/menu/new-day');
assert.equal(config.menu.items[0].forUserType, 'moderator');
assert.equal(config.forms, undefined);
for (const mark of ['/daily', '/new-day', '/on-app-install', '/scheduler']) {
  assert.ok(serverCode.includes(mark), `the server bundle lacks ${mark}`);
}
for (const mark of ['/increment', '/decrement', 'example-form', 'exampleForm', 'post-create']) {
  assert.ok(!serverCode.includes(mark), `the template is still in the server bundle: ${mark}`);
}

const out = resolve(app, 'dist/test-daily-post');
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
      input: resolve(app, 'src/server/core/daily-post.ts'),
      output: { format: 'cjs', entryFileNames: 'daily-post.cjs' },
    },
  },
});
const quiet = { info: console.info, warn: console.warn, error: console.error };
console.info = console.warn = console.error = () => {};
const { ensureDayPost, POSTING_FIELD, CLAIM_STALE_MS } = createRequire(
  import.meta.url
)(resolve(out, 'daily-post.cjs'));

/** A subreddit and its Redis, in memory. */
function world() {
  const w = {
    hashes: new Map(),
    posts: [], // { id, title, data, state, pinned }
    failSubmit: false,
    failPin: false,
    submitGate: null, // a promise submit waits on, to hold two askers in the air
    deps: {
      submit: async (title, data) => {
        if (w.submitGate) await w.submitGate;
        if (w.failSubmit) throw new Error('reddit said no');
        const id = `t3_p${w.posts.length + 1}`;
        w.posts.push({ id, title, data, state: 'live', pinned: false });
        return id;
      },
      postState: async (id) => w.posts.find((p) => p.id === id)?.state ?? 'gone',
      pin: async (id) => {
        if (w.failPin) throw new Error('no pin');
        w.posts.find((p) => p.id === id).pinned = true;
      },
      unpin: async (id) => {
        w.posts.find((p) => p.id === id).pinned = false;
      },
      hGet: async (key, field) => w.hashes.get(key)?.[field],
      hSetNX: async (key, field, value) => {
        const h = w.hashes.get(key) ?? {};
        w.hashes.set(key, h);
        if (field in h) return 0;
        h[field] = value;
        return 1;
      },
      hSet: async (key, fields) => {
        w.hashes.set(key, { ...(w.hashes.get(key) ?? {}), ...fields });
      },
      hDel: async (key, fields) => {
        const h = w.hashes.get(key);
        if (h) for (const f of fields) delete h[f];
      },
    },
  };
  return w;
}

// 2. The first asker makes the day's post.
const w = world();
const day4 = new Date('2026-11-30T13:00:00Z');
const first = await ensureDayPost(w.deps, day4, 'scheduler');
assert.equal(first.kind, 'made');
assert.equal(first.replaced, null);
assert.equal(w.posts.length, 1);
assert.equal(w.posts[0].title, 'A Flock to Talk About · Day #4 · Mon 30 Nov');
assert.deepEqual(w.posts[0].data, { day: 4, pasture: { seed: 686477660, sheep: 80 } });
assert.equal(w.posts[0].pinned, true);
const meta = w.hashes.get('day:4:meta');
assert.equal(meta.postId, 't3_p1');
assert.equal(meta.date, '2026-11-30');
assert.equal(meta['pasture.seed'], '686477660');
assert.equal(POSTING_FIELD in meta, false, 'the claim was left in the meta');

// 3. Anyone asking again that day gets the same post, up to the last second of the UTC day.
for (const [asker, at] of [
  ['menu', '2026-11-30T13:00:01Z'],
  ['install', '2026-11-30T18:30:00Z'],
  ['scheduler', '2026-11-30T23:59:59Z'],
]) {
  const again = await ensureDayPost(w.deps, new Date(at), asker);
  assert.deepEqual(again, { kind: 'already', daily: first.daily, postId: 't3_p1' });
}
assert.equal(w.posts.length, 1);

// 4. The next UTC day has its own post, and yesterday's is unpinned.
const next = await ensureDayPost(w.deps, new Date('2026-12-01T00:00:00Z'), 'menu');
assert.equal(next.kind, 'made');
assert.equal(w.posts[1].title, 'A Flock to Talk About · Day #5 · Tue 1 Dec');
assert.equal(w.posts[1].data.day, 5);
assert.notDeepEqual(w.posts[1].data.pasture, w.posts[0].data.pasture);
assert.equal(w.posts[0].pinned, false);
assert.equal(w.posts[1].pinned, true);
assert.equal(w.hashes.get('day:4:meta').postId, 't3_p1');

// 5. A post that is gone is replaced, by every asker, on the same course. One that cannot be looked up is not.
for (const asker of ['menu', 'scheduler', 'install']) {
  const r = world();
  await ensureDayPost(r.deps, day4, 'scheduler');
  r.posts[0].state = 'unknown';
  assert.equal((await ensureDayPost(r.deps, day4, asker)).kind, 'already');
  assert.equal(r.posts.length, 1);
  r.posts[0].state = 'gone';
  const made = await ensureDayPost(r.deps, day4, asker);
  assert.deepEqual(made, { kind: 'made', daily: first.daily, postId: 't3_p2', replaced: 't3_p1' });
  assert.deepEqual(r.posts[1].data, r.posts[0].data);
  assert.equal(r.posts[1].title, r.posts[0].title);
  assert.equal(r.hashes.get('day:4:meta').postId, 't3_p2');
  assert.equal((await ensureDayPost(r.deps, day4, asker)).kind, 'already');
  assert.equal(r.posts.length, 2);
}

// 6a. Two askers at the same moment: one post.
const race = world();
let open;
race.submitGate = new Promise((go) => (open = go));
const a = ensureDayPost(race.deps, day4, 'scheduler');
const b = ensureDayPost(race.deps, day4, 'menu');
const bResult = await b;
open();
const aResult = await a;
assert.equal(aResult.kind, 'made');
assert.equal(bResult.kind, 'busy');
assert.equal(race.posts.length, 1);
race.submitGate = null;
assert.equal((await ensureDayPost(race.deps, day4, 'menu')).kind, 'already');

// 6b. Reddit refuses the post: the asker is told, and the day is free for the next one.
const fail = world();
fail.failSubmit = true;
await assert.rejects(ensureDayPost(fail.deps, day4, 'scheduler'), /reddit said no/);
assert.equal(fail.posts.length, 0);
assert.equal(POSTING_FIELD in fail.hashes.get('day:4:meta'), false);
fail.failSubmit = false;
assert.equal((await ensureDayPost(fail.deps, day4, 'menu')).kind, 'made');

// 6c. A claim left by a request that died holds for CLAIM_STALE_MS, then is taken over.
const dead = world();
dead.hashes.set('day:4:meta', { [POSTING_FIELD]: String(day4.getTime()) });
const soon = new Date(day4.getTime() + CLAIM_STALE_MS - 1);
assert.equal((await ensureDayPost(dead.deps, soon, 'menu')).kind, 'busy');
const later = new Date(day4.getTime() + CLAIM_STALE_MS);
assert.equal((await ensureDayPost(dead.deps, later, 'menu')).kind, 'made');
assert.equal(dead.posts.length, 1);

// 6d. The pin failing does not undo the post.
const nopin = world();
nopin.failPin = true;
assert.equal((await ensureDayPost(nopin.deps, day4, 'scheduler')).kind, 'made');
assert.equal(nopin.hashes.get('day:4:meta').postId, 't3_p1');

Object.assign(console, quiet);
console.log(
  `the daily post: "${w.posts[0].title}" made once however often it is asked for, the next day "${w.posts[1].title}" with yesterday's unpinned; a post that is gone is replaced on the same course; two askers at once make one; a refused post frees the day`
);
console.log('daily post check passed');
