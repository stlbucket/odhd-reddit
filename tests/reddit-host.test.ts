import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { daily, DAY_URL } from '../reddit/app/src/host/daily';
import { REDDIT_HOST } from '../reddit/app/src/host/reddit-host';
import { dayAnswer, dayMeta, dayMetaKey, postDataAt } from '../reddit/app/src/server/core/day';
import { dailyCourse } from '../src/game/daily';
import { SIM_VERSION } from '../src/game/runlog';
import { readout, sendRun, SPIKE_URL, spikeRunEnded, type SpikeAnswer } from '../reddit/app/src/host/spike-replay';
import { Session } from '../src/game/session';
import { engineMathsProbe, judgeRun, mathsProbe, sessionFingerprint, type SpikeBody, type SpikeRun } from '../src/game/spike';
import { DEFAULT_HOST, hostMode, isUpright, resolveHost } from '../src/ui/host';

/** Reddit's config (reddit/app/src/host/), laid over the website's values as the game does at start-up. */
describe("Reddit's host config", () => {
  it('is taken whole: the game finds nothing in it to ignore', () => {
    const warnings: string[] = [];
    resolveHost(REDDIT_HOST, (m) => warnings.push(m));
    expect(warnings).toEqual([]);
  });

  it("gives Pasture alone, the page always upright, the arcade pad, no full screen, no install, no start menu, and the day's run first", () => {
    expect(resolveHost(REDDIT_HOST, () => {})).toEqual({ modes: ['pasture'], upright: 'always', pad: 'arcade', fullscreen: false, install: false, startMenu: false, dayFirst: true, mayDiagnose: REDDIT_HOST.mayDiagnose, daily: REDDIT_HOST.daily, spikeRunEnded });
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

  it("Reddit's host script asks for the day as it is evaluated, before it hands the game its config", async () => {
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
      expect(asked).toEqual(['/api/day before the config']);
      const host = resolveHost(page.__sheepHost as typeof REDDIT_HOST, () => {});
      expect(await host.daily()).toEqual(dailyCourse(4)); // what main.ts calls: the answer already asked for
      expect(asked).toHaveLength(1);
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

/** THROWAWAY with Spike B (reddit/docs/plan.md; issue #44): Reddit's sender and what its box says. The real route is posted to in reddit/app/tools/test-replay.mjs. */
describe("Reddit's spikeRunEnded", () => {
  const ended = (skipped: SpikeRun['skipped'] = null): SpikeRun => {
    const s = new Session('competition', 7, true);
    s.issue('away');
    s.runTicks(200);
    s.finishRun();
    return { log: s.runLog(), fingerprint: sessionFingerprint(s), checkpoints: [], sheep: s.sim.sheep.length, maths: mathsProbe(), engineMaths: engineMathsProbe(), skipped };
  };
  /** A server that judges as the route does. */
  const server = (change: (body: SpikeBody) => void = () => {}) =>
    vi.fn((_url: string, init: { body: string }) => {
      const body = JSON.parse(init.body) as SpikeBody;
      change(body);
      const r = judgeRun(body);
      const answer: SpikeAnswer = r.ok ? { ok: true, simVersion: body.log.simVersion, ms: 12, ...r.verdict } : { ok: false, reason: r.reason, message: r.message };
      return Promise.resolve({ status: r.ok ? 200 : 400, json: () => Promise.resolve(answer as unknown) });
    });

  it('posts the log, the fingerprint and the checkpoints to the spike endpoint, and reads a match', async () => {
    const run = ended();
    const fetcher = server();
    const outcome = await sendRun(run, fetcher);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0]![0]).toBe(SPIKE_URL);
    expect(fetcher.mock.calls[0]![1]).toMatchObject({ method: 'POST', headers: { 'content-type': 'application/json' } });
    expect(JSON.parse(fetcher.mock.calls[0]![1].body)).toEqual({ log: run.log, fingerprint: run.fingerprint, checkpoints: [], maths: run.maths, engineMaths: run.engineMaths });
    expect(outcome).toMatchObject({ kind: 'replayed', answer: { same: true, matches: true, fingerprintMatches: true } });
    const r = readout(run, outcome);
    expect(r.tone).toBe('good');
    expect(r.lines[0]).toBe('Spike B: MATCH');
    const text = r.lines.join('\n');
    expect(text).toContain(`competition seed 7 · 8 sheep · 200 ticks · 2 inputs`);
    expect(text).toContain(`score: phone ${run.log.claimed.score}, server ${run.log.claimed.score}: same`);
    expect(text).toContain(`fingerprint: phone ${run.fingerprint}, server ${run.fingerprint}: same`);
    expect(text).toMatch(/server replay: 12 ms, 0\.060 ms a tick, 8 sheep · waited \d+\.\d s · sim version 5/);
    expect(text).toContain('sim maths (stdlib): phone and server alike');
    expect(text).toContain('engine maths (not used by the sim): phone and server alike');
  });

  it('reads a mismatch when the server replays another run or reaches another fingerprint', async () => {
    const run = ended();
    const other = await sendRun(run, server((body) => (body.log.inputs[0] = [0, 'cmd', 'come_by'])));
    expect(readout(run, other)).toMatchObject({ tone: 'bad' });
    expect(readout(run, other).lines[0]).toBe('Spike B: MISMATCH');
    const wrong = await sendRun({ ...run, fingerprint: 'deadbeef' }, server());
    const text = readout(run, wrong).lines.join('\n');
    expect(text).toContain('Spike B: MISMATCH');
    expect(text).toMatch(/score: .*: same/);
    expect(text).toMatch(/fingerprint: phone deadbeef, server [0-9a-f]{8}: DIFFERENT/);
  });

  it('after a mismatch says what a replay on the device itself came to: the engines differ, or the recorder is at fault', async () => {
    const run = ended();
    // another engine: the server's replay ends elsewhere, the device's own replay ends where its game did
    const engines = await sendRun({ ...run, fingerprint: 'deadbeef', engineMaths: { ...run.engineMaths, sin: '00000000' } }, server());
    const here = judgeRun(run);
    if (!here.ok) throw new Error(here.message);
    expect(readout(run, engines, 'pending').lines.at(-1)).toBe('replaying here…');
    const text = readout(run, engines, here.verdict).lines.join('\n');
    expect(text).toContain('engine maths (not used by the sim): phone and server DIFFER in sin');
    expect(text).toContain('sim maths (stdlib): phone and server alike');
    expect(text).toContain('replayed here: ends where this game did. The log is sound: the two engines differ');
    // a recorder that missed a press: the device's own replay does not end where its game did either
    const missed = judgeRun({ ...run, fingerprint: 'deadbeef' });
    if (!missed.ok) throw new Error(missed.message);
    expect(readout(run, engines, missed.verdict).lines.at(-1)).toBe('replayed here: NOT where this game did. The recorder is at fault, not the engines');
    expect(readout(run, engines, null).lines.at(-1)).toBe('replayed here: this log does not replay');
  });

  it('does not send a run that began with restart or "new", or on changed params, and says why', async () => {
    const fetcher = server();
    for (const why of ['not-fresh', 'tuned'] as const) {
      const run = ended(why);
      const outcome = await sendRun(run, fetcher);
      expect(outcome).toEqual({ kind: 'skipped', why });
      expect(readout(run, outcome)).toMatchObject({ tone: 'none' });
      expect(readout(run, outcome).lines[0]).toBe('Spike B: NOT SENT');
    }
    expect(readout(ended('not-fresh'), { kind: 'skipped', why: 'not-fresh' }).lines.join(' ')).toContain('open it again and pick the game from the start menu');
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('shows the refusal\'s reason, and a request that failed, without throwing', async () => {
    const run = ended();
    const refused = await sendRun(run, server((body) => (body.log.simVersion += 1)));
    expect(refused).toMatchObject({ kind: 'refused', reason: 'version' });
    expect(readout(run, refused).lines[0]).toBe('Spike B: REFUSED (version) (not a mismatch)');
    const down = await sendRun(run, () => Promise.reject(new Error('Load failed')));
    expect(down).toMatchObject({ kind: 'failed', message: 'Load failed', timedOut: false });
    expect(readout(run, down).lines.join(' ')).toContain(`phone: score ${run.log.claimed.score}, out 0, fingerprint ${run.fingerprint}`);
    const html = await sendRun(run, () => Promise.resolve({ status: 502, json: () => Promise.reject(new SyntaxError('Unexpected token <')) }));
    expect(html).toMatchObject({ kind: 'failed', message: 'HTTP 502: Unexpected token <' });
    expect(readout(run, null, undefined, 7400)).toMatchObject({ tone: 'wait' });
    expect(readout(run, null, undefined, 7400).lines[0]).toBe('Spike B: sending the run… 7 s');
  });

  it('a request that is cut off or never answers reads as no answer, with the time waited, never as a mismatch', async () => {
    const run = ended();
    // Reddit ended the request at its limit: an error page after 30 s
    let clock = 0;
    const cut = await sendRun(
      run,
      () => {
        clock = 30_400;
        return Promise.resolve({ status: 504, json: () => Promise.reject(new SyntaxError('Unexpected token <')) });
      },
      45_000,
      () => clock,
    );
    expect(cut).toEqual({ kind: 'failed', message: 'HTTP 504: Unexpected token <', ms: 30_400, timedOut: false });
    const box = readout(run, cut);
    expect(box.tone).toBe('none');
    expect(box.lines[0]).toBe('Spike B: NO ANSWER after 30.4 s (not a mismatch)');
    expect(box.lines.join(' ')).toContain('most likely ran out of time');
    expect(box.lines.join(' ')).not.toContain('MISMATCH');
    // nothing ever comes back: the page stops waiting
    const silent = await sendRun(run, () => new Promise(() => {}), 30);
    expect(silent).toMatchObject({ kind: 'failed', timedOut: true });
    expect(readout(run, silent).lines[0]).toMatch(/^Spike B: NO ANSWER after 0\.\d s \(not a mismatch\)$/);
    // a quick failure is not blamed on the time limit
    expect(readout(run, { kind: 'failed', message: 'HTTP 401', ms: 300, timedOut: false }).lines.join(' ')).toContain('the request failed: nothing was compared');
  });

  it('a server that ran out of time answers with how far it got: a match so far is not a match, and not a mismatch', async () => {
    const s = new Session('competition', 7, true);
    const checkpoints: [number, string][] = [];
    s.issue('away');
    for (let t = 60; t <= 600; t += 60) {
      s.runTicks(60);
      checkpoints.push([t, sessionFingerprint(s)]);
    }
    s.finishRun();
    const run: SpikeRun = { ...ended(), log: s.runLog(), fingerprint: sessionFingerprint(s), checkpoints };
    // a server whose clock passes its budget on the fourth look
    const slow = vi.fn((_url: string, init: { body: string }) => {
      let looks = 0;
      const r = judgeRun(JSON.parse(init.body) as SpikeBody, 1000, () => (looks++ < 4 ? 0 : 5000));
      if (!r.ok) throw new Error(r.message);
      return Promise.resolve({ status: 200, json: () => Promise.resolve({ ok: true, simVersion: 4, ms: 5000, ...r.verdict } as unknown) });
    });
    const outcome = await sendRun(run, slow);
    expect(outcome).toMatchObject({ kind: 'replayed', answer: { gaveUp: true, ticksReplayed: 240, replayed: null, matches: null, fingerprint: null, fingerprintMatches: null, same: true, checkpoints: { sent: 4, same: 4, lastSame: 240, firstDiff: null } } });
    const box = readout(run, outcome);
    expect(box.tone).toBe('part');
    expect(box.lines[0]).toBe('Spike B: MATCH SO FAR (the server ran out of time)');
    expect(box.lines.join('\n')).toContain('the server stopped at tick 240 of 600: no final score or fingerprint');
    expect(box.lines.join('\n')).toContain('checkpoints: 4 of 4 same');
    // …and a checkpoint that differs before it stopped is a mismatch all the same
    const drifted = await sendRun({ ...run, checkpoints: checkpoints.map((c, i) => (i === 1 ? [c[0], 'ffffffff'] : c)) }, slow);
    expect(readout(run, drifted)).toMatchObject({ tone: 'bad' });
    expect(readout(run, drifted).lines[0]).toBe('Spike B: MISMATCH');
  });
});
