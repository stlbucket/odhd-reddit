import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { daily, DAY_URL } from '../reddit/app/src/host/daily';
import { REDDIT_HOST } from '../reddit/app/src/host/reddit-host';
import { dayAnswer, dayMeta, dayMetaKey, postDataAt } from '../reddit/app/src/server/core/day';
import { dailyCourse } from '../src/game/daily';
import { SIM_VERSION } from '../src/game/runlog';
import { CHECKPOINT_URL, RUN_URL, runCheckpoint, runEnd, runStart, START_URL, VERIFY_URL, verifyRun } from '../reddit/app/src/host/run';
import { Session } from '../src/game/session';
import { DEFAULT_HOST, hostMode, isUpright, resolveHost } from '../src/ui/host';

/** Reddit's config (reddit/app/src/host/), laid over the website's values as the game does at start-up. */
describe("Reddit's host config", () => {
  it('is taken whole: the game finds nothing in it to ignore', () => {
    const warnings: string[] = [];
    resolveHost(REDDIT_HOST, (m) => warnings.push(m));
    expect(warnings).toEqual([]);
  });

  it("gives Pasture alone, the page always upright, the arcade pad, no full screen, no install, voice commands offered, no start menu, and the day's run first", () => {
    expect(resolveHost(REDDIT_HOST, () => {})).toEqual({ modes: ['pasture'], upright: 'always', pad: 'arcade', fullscreen: false, install: false, voice: true, startMenu: false, dayFirst: true, mayDiagnose: REDDIT_HOST.mayDiagnose, version: REDDIT_HOST.version, daily: REDDIT_HOST.daily, dayRun: REDDIT_HOST.dayRun, runStart: REDDIT_HOST.runStart, runCheckpoint: REDDIT_HOST.runCheckpoint, runEnd: REDDIT_HOST.runEnd, verifyRun: REDDIT_HOST.verifyRun, board: REDDIT_HOST.board, streak: REDDIT_HOST.streak, saved: REDDIT_HOST.saved, save: REDDIT_HOST.save, logIn: REDDIT_HOST.logIn, mayJoin: REDDIT_HOST.mayJoin, join: REDDIT_HOST.join, libraryStandings: REDDIT_HOST.libraryStandings, libraryBoard: REDDIT_HOST.libraryBoard, libraryStart: REDDIT_HOST.libraryStart, libraryCheckpoint: REDDIT_HOST.libraryCheckpoint, libraryEnd: REDDIT_HOST.libraryEnd, boardRun: REDDIT_HOST.boardRun });
    expect(typeof REDDIT_HOST.verifyRun).toBe('function');
  });

  it('opens no other game by ?mode=, and is upright on any screen', () => {
    const host = resolveHost(REDDIT_HOST, () => {});
    expect(hostMode(host, 'jerky')).toEqual({ urlMode: null, mode: 'pasture' });
    expect(hostMode(host, 'competition')).toEqual({ urlMode: null, mode: 'pasture' }); // not on Reddit for now (owner 2026-11-27)
    expect(isUpright(host, () => false)).toBe(true);
  });

  it('has no start menu: with no game asked for (main.ts asks for none there) the page opens Pasture, the daily game', () => {
    const host = resolveHost(REDDIT_HOST, () => {});
    expect(host.startMenu).toBe(false);
    expect(hostMode(host, null)).toEqual({ urlMode: null, mode: 'pasture' });
  });

  it('changes every entry the website has (a new entry is decided for Reddit too)', () => {
    expect(Object.keys(REDDIT_HOST).sort()).toEqual(Object.keys(DEFAULT_HOST).sort());
  });
});

/** The daily course on Reddit (plan M1): what the server gives a post, and what the game is told when it asks. */
describe("Reddit's daily", () => {
  const answering = (status: number, body: unknown) => vi.fn((_url: string, _init: { cache: 'no-store' }) => Promise.resolve({ ok: status >= 200 && status < 300, json: () => Promise.resolve(body) }));

  it('a post made on a day carries that UTC day\'s course, and nothing but Pasture', () => {
    const data = postDataAt(new Date('2026-11-30T13:00:00Z'));
    expect(data).toEqual(dailyCourse(4));
    expect(data).toEqual({ day: 4, pasture: { seed: 686477660, sheep: 80 } });
    expect(postDataAt(new Date('2026-11-27T00:00:00Z')).day).toBe(1);
    expect(JSON.stringify(data).length).toBeLessThan(2000); // post data holds 2 KB
  });

  it('the day\'s meta in Redis names the post, the date, the physics and the course', () => {
    expect(dayMetaKey(4)).toBe('day:4:meta');
    expect(dayMeta(dailyCourse(4), 't3_abc')).toEqual({ postId: 't3_abc', date: '2026-11-30', simVersion: String(SIM_VERSION), 'pasture.seed': '686477660', 'pasture.sheep': '80' });
  });

  it('a post answers with its own day, and a post with none says so', () => {
    expect(dayAnswer(JSON.parse(JSON.stringify(postDataAt(new Date('2026-11-28T09:00:00Z')))))).toEqual({ daily: dailyCourse(2) });
    expect(dayAnswer(undefined)).toEqual({ daily: null }); // a post made before there were dailies
    expect(dayAnswer({ count: 3 })).toEqual({ daily: null });
  });

  it('the game is told the day by the server, through the host', async () => {
    const fetcher = answering(200, dayAnswer(dailyCourse(4)));
    expect(await daily(fetcher)).toEqual(dailyCourse(4));
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0]![0]).toBe(DAY_URL);
    expect(DAY_URL).toBe('/api/day');
  });

  it('anything but a day is no daily, and nothing throws', async () => {
    expect(await daily(answering(200, { daily: null }))).toBeNull();
    expect(await daily(answering(200, { daily: { day: 4, pasture: { seed: 1, sheep: 500 } } }))).toBeNull();
    expect(await daily(answering(200, null))).toBeNull();
    expect(await daily(answering(200, 'day 4'))).toBeNull();
    expect(await daily(answering(500, dayAnswer(dailyCourse(4))))).toBeNull();
    expect(await daily(() => Promise.reject(new Error('Load failed')))).toBeNull();
    expect(await daily(() => Promise.resolve({ ok: true, json: () => Promise.reject(new SyntaxError('Unexpected token <')) }))).toBeNull();
  });

  it('a server that never answers is not waited for, and the console says the course is not the day\'s', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const began = Date.now();
    expect(await daily(() => new Promise(() => {}), 30)).toBeNull();
    expect(Date.now() - began).toBeLessThan(1000);
    expect(warn.mock.calls.map((c) => String(c[0]))).toEqual(["[daily] no answer from /api/day in 30 ms: not the day's course, a course of its own"]);
    warn.mockRestore();
  });
});

/**
 * The day is asked for before the game's assets (docs/decisions.md 2026-11-27 "The day before the assets"): Reddit's
 * host script sends the request as it is evaluated, ahead of the game's own script, and the game is given that answer.
 * Each test takes the module anew: it remembers the request it sent ahead.
 */
describe("Reddit's daily, asked ahead of the game", () => {
  const fresh = async () => {
    vi.resetModules();
    return await import('../reddit/app/src/host/daily');
  };
  const tick = (ms: number) => new Promise((done) => setTimeout(done, ms));
  type Res = { ok: boolean; json(): Promise<unknown> };

  it('the request goes out when it is asked ahead, and the game is given its answer with no second request', async () => {
    const m = await fresh();
    const fetcher = vi.fn((_url: string, _init: { cache: 'no-store' }) => Promise.resolve({ ok: true, json: () => Promise.resolve(dayAnswer(dailyCourse(4)) as unknown) }));
    m.askAhead(fetcher);
    expect(fetcher).toHaveBeenCalledTimes(1); // sent at once, not when the game asks
    expect(fetcher.mock.calls[0]![0]).toBe('/api/day');
    m.askAhead(fetcher);
    const later = vi.fn(() => Promise.reject(new Error('a second request')));
    expect(await m.daily(later)).toEqual(dailyCourse(4));
    expect(await m.daily(later)).toEqual(dailyCourse(4)); // and again: the same answer
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(later).not.toHaveBeenCalled();
  });

  it('an answer that came while the game was still loading is the day, however long the loading took', async () => {
    const m = await fresh();
    m.askAhead(() => Promise.resolve({ ok: true, json: () => Promise.resolve(dayAnswer(dailyCourse(2)) as unknown) }));
    await tick(40); // the game's script downloads and starts: longer than the patience below
    expect(await m.daily(undefined, 10)).toEqual(dailyCourse(2));
  });

  it('the patience runs from when the game asks: a slow answer has the time before that as well', async () => {
    const m = await fresh();
    let answer: (res: Res) => void = () => {};
    m.askAhead(() => new Promise<Res>((done) => (answer = done)));
    await tick(40);
    const day = m.daily(undefined, 60); // asked 40 ms after the request went out
    setTimeout(() => answer({ ok: true, json: () => Promise.resolve(dayAnswer(dailyCourse(3)) as unknown) }), 20);
    expect(await day).toEqual(dailyCourse(3)); // 60 ms after the request: in time
  });

  it('with no answer in time there is no daily, and the request is ended', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const m = await fresh();
    let signal: AbortSignal | undefined;
    m.askAhead((_url, init) => {
      signal = init.signal;
      return new Promise(() => {});
    });
    expect(await m.daily(undefined, 20)).toBeNull();
    expect(signal?.aborted).toBe(true);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it("Reddit's host script asks for the day and the saved settings as it is evaluated, before it hands the game its config", async () => {
    vi.resetModules();
    const asked: string[] = [];
    const page: { __sheepHost?: unknown } = {};
    vi.stubGlobal('window', page);
    vi.stubGlobal('fetch', (url: string) => {
      asked.push(`${url} ${page.__sheepHost === undefined ? 'before' : 'after'} the config`);
      return Promise.resolve({ ok: true, json: () => Promise.resolve(dayAnswer(dailyCourse(4))) });
    });
    try {
      await import('../reddit/app/src/host/host');
      // and for the player's saved settings and flags with it (plan M15)
      expect(asked).toEqual(['/api/day before the config', '/api/settings before the config']);
      const host = resolveHost(page.__sheepHost as typeof REDDIT_HOST, () => {});
      expect(await host.daily()).toEqual(dailyCourse(4)); // what main.ts calls: the answer already asked for
      await host.saved();
      expect(asked).toHaveLength(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("the copied page loads the host script ahead of the game's own, so the day is asked for before any asset", () => {
    const copy = readFileSync(new URL('../reddit/app/tools/copy-game.sh', import.meta.url), 'utf8');
    expect(copy).toContain(`s|</title>|</title><link rel="stylesheet" href="./error-box.css" /><script src="./error-box.js"></script><script src="./host.js"></script>|`);
    const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    expect(page.indexOf('</title>')).toBeGreaterThan(0);
    expect(page.indexOf('</title>')).toBeLessThan(page.indexOf('<script type="module"')); // the head, before the game's script
    // …and the game asks its host for the day before it loads a model or a sound
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    expect(main.indexOf('host.daily()')).toBeGreaterThan(0);
    expect(main.indexOf('host.daily()')).toBeLessThan(main.indexOf('loadModels(loaders'));
    expect(main.indexOf('host.daily()')).toBeLessThan(main.indexOf('loadSound()'));
  });
});

/** The day's scored run on Reddit (reddit/docs/plan.md, M5): what each host function posts and what it makes of the answer. The server's own rules are in tests/reddit-runs.test.ts. */
describe("Reddit's run functions", () => {
  type Init = { method: 'POST'; headers: Record<string, string>; body: string; keepalive?: boolean };
  const answering = (answer: unknown, ok = true) => vi.fn((_url: string, _init: Init) => Promise.resolve({ ok, json: () => Promise.resolve(answer) }));
  const down = () => vi.fn((_url: string, _init: Init) => Promise.reject(new Error('offline')));
  const log = () => {
    const s = new Session('pasture', dailyCourse(4).pasture.seed, true, dailyCourse(4).pasture.sheep);
    s.issue('away');
    s.runTicks(30);
    return s.runLog();
  };

  it("the attempt is told with the day, in the same answer and with no second request", async () => {
    vi.resetModules();
    const m = await import('../reddit/app/src/host/daily');
    const fetcher = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ ...dayAnswer(dailyCourse(4)), run: { state: 'spent', score: 1200 } } as unknown) }));
    m.askAhead(fetcher);
    expect(await m.daily()).toEqual(dailyCourse(4));
    expect(await m.dayRun()).toEqual({ state: 'spent', score: 1200 });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('an answer with no attempt in it (an older server, an error), or one of another shape, is nobody saying', async () => {
    for (const run of [undefined, null, 'spent', { state: 'maybe' }]) {
      vi.resetModules();
      const m = await import('../reddit/app/src/host/daily');
      m.askAhead(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ ...dayAnswer(dailyCourse(4)), run } as unknown) }));
      expect(await m.dayRun()).toBeNull();
      expect(await m.daily()).toEqual(dailyCourse(4)); // and the day is still the day
    }
    vi.resetModules();
    const m = await import('../reddit/app/src/host/daily');
    m.askAhead(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ daily: null, run: { state: 'unused' } } as unknown) }));
    expect(await m.dayRun()).toBeNull(); // no day: no attempt
  });

  it('a visitor who is not logged in is told so with the day, and has no score (plan M14)', async () => {
    vi.resetModules();
    const m = await import('../reddit/app/src/host/daily');
    m.askAhead(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ ...dayAnswer(dailyCourse(4)), run: { state: 'logged-out', score: 7 } } as unknown) }));
    expect(await m.dayRun()).toEqual({ state: 'logged-out' });
    expect(await m.daily()).toEqual(dailyCourse(4));
  });

  it("log in opens Reddit's prompt, never throws, and the website's does nothing (plan M14)", async () => {
    const { logIn } = await import('../reddit/app/src/host/login');
    const prompt = vi.fn();
    logIn(prompt);
    await Promise.resolve();
    expect(prompt).toHaveBeenCalledTimes(1);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(() => logIn(() => Promise.reject(new Error('no Reddit here')))).not.toThrow();
    await new Promise((done) => setTimeout(done, 0));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('no Reddit here'));
    warn.mockRestore();
    expect(typeof REDDIT_HOST.logIn).toBe('function');
    expect(DEFAULT_HOST.logIn()).toBeUndefined();
    // Devvit's client is in the host script only by a name the build points at the package: the game's own check needs no Devvit
    const code = readFileSync(new URL('../reddit/app/src/host/login.ts', import.meta.url), 'utf8');
    expect([...code.matchAll(/import\('([^']+)'\)/g)].map((x) => x[1])).toEqual(['virtual:devvit-client']);
  });

  it("runStart posts the day and is a yes only on the server's plain yes", async () => {
    const yes = answering({ scored: true });
    expect(await runStart(4, yes)).toBe(true);
    expect(yes.mock.calls[0]![0]).toBe(START_URL);
    expect(START_URL).toBe('/api/start');
    expect(JSON.parse(yes.mock.calls[0]![1].body)).toEqual({ day: 4 });
    expect(await runStart(4, answering({ scored: false, reason: 'spent' }))).toBe(false);
    expect(await runStart(4, answering({ scored: true }, false))).toBe(false); // an error status
    expect(await runStart(4, answering('yes'))).toBe(false);
    expect(await runStart(4, down())).toBe(false);
  });

  it('runCheckpoint posts the run so far with keepalive, and a failure is nothing', async () => {
    const fetcher = answering({ ok: true });
    const run = log();
    runCheckpoint(4, run, fetcher);
    expect(fetcher.mock.calls[0]![0]).toBe(CHECKPOINT_URL);
    expect(CHECKPOINT_URL).toBe('/api/checkpoint');
    expect(fetcher.mock.calls[0]![1].keepalive).toBe(true);
    expect(JSON.parse(fetcher.mock.calls[0]![1].body)).toEqual({ day: 4, log: run });
    expect(() => runCheckpoint(4, run, down())).not.toThrow();
    await Promise.resolve();
  });

  it("runEnd posts the finished run and answers its place; no answer is null", async () => {
    const fetcher = answering({ scored: true, rank: 3, of: 17 });
    const run = log();
    expect(await runEnd(4, run, fetcher)).toEqual({ scored: true, rank: 3, of: 17 });
    expect(fetcher.mock.calls[0]![0]).toBe(RUN_URL);
    expect(RUN_URL).toBe('/api/run');
    expect(JSON.parse(fetcher.mock.calls[0]![1].body)).toEqual({ day: 4, log: run });
    expect(await runEnd(4, run, answering({ scored: false, reason: 'too-fast' }))).toEqual({ scored: false, reason: 'too-fast' });
    expect(await runEnd(4, run, answering('ok'))).toBeNull();
    expect(await runEnd(4, run, down())).toBeNull();
  });

  it('verifyRun posts the day and the name and hands back the verdict, or says there was no answer', async () => {
    const verdict = { ok: true, day: 4, username: 'shep', state: 'finished', outcome: 'match', verified: true, claimed: 10, replayed: 10, ticks: 30, ticksReplayed: 30, ms: 5 };
    const fetcher = answering(verdict);
    expect(await verifyRun(4, 'shep', fetcher)).toEqual(verdict);
    expect(fetcher.mock.calls[0]![0]).toBe(VERIFY_URL);
    expect(VERIFY_URL).toBe('/api/verify');
    expect(JSON.parse(fetcher.mock.calls[0]![1].body)).toEqual({ day: 4, username: 'shep' });
    expect(await verifyRun(4, '', down())).toMatchObject({ ok: false, reason: 'no-answer' });
    expect(await verifyRun(4, '', answering(null))).toMatchObject({ ok: false, reason: 'no-answer' });
  });
});
