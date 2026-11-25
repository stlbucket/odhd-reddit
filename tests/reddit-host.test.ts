import { describe, expect, it, vi } from 'vitest';
import { REDDIT_HOST } from '../reddit/app/src/host/reddit-host';
import { readout, sendRun, SPIKE_URL, spikeRunEnded, type SpikeAnswer } from '../reddit/app/src/host/spike-replay';
import { Session } from '../src/game/session';
import { judgeRun, mathsProbe, sessionFingerprint, type SpikeBody, type SpikeRun } from '../src/game/spike';
import { DEFAULT_HOST, hostMode, isUpright, resolveHost } from '../src/ui/host';

/** Reddit's config (reddit/app/src/host/), laid over the website's values as the game does at start-up. */
describe("Reddit's host config", () => {
  it('is taken whole: the game finds nothing in it to ignore', () => {
    const warnings: string[] = [];
    resolveHost(REDDIT_HOST, (m) => warnings.push(m));
    expect(warnings).toEqual([]);
  });

  it('gives the two daily games, the page always upright, the arcade pad, no full screen and no install', () => {
    expect(resolveHost(REDDIT_HOST, () => {})).toEqual({ modes: ['pasture', 'competition'], upright: 'always', pad: 'arcade', fullscreen: false, install: false, spikeRunEnded });
  });

  it('opens no other game by ?mode=, and is upright on any screen', () => {
    const host = resolveHost(REDDIT_HOST, () => {});
    expect(hostMode(host, 'jerky')).toEqual({ urlMode: null, mode: 'pasture' });
    expect(hostMode(host, 'competition')).toEqual({ urlMode: 'competition', mode: 'competition' });
    expect(isUpright(host, () => false)).toBe(true);
  });

  it('changes every entry the website has (a new entry is decided for Reddit too)', () => {
    expect(Object.keys(REDDIT_HOST).sort()).toEqual(Object.keys(DEFAULT_HOST).sort());
  });
});

/** THROWAWAY with Spike B (reddit/docs/plan.md; issue #44): Reddit's sender and what its box says. The real route is posted to in reddit/app/tools/test-replay.mjs. */
describe("Reddit's spikeRunEnded", () => {
  const ended = (skipped: SpikeRun['skipped'] = null): SpikeRun => {
    const s = new Session('competition', 7, true);
    s.issue('away');
    s.runTicks(200);
    s.finishRun();
    return { log: s.runLog(), fingerprint: sessionFingerprint(s), checkpoints: [], maths: mathsProbe(), skipped };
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
    expect(JSON.parse(fetcher.mock.calls[0]![1].body)).toEqual({ log: run.log, fingerprint: run.fingerprint, checkpoints: [], maths: run.maths });
    expect(outcome).toMatchObject({ kind: 'replayed', answer: { same: true, matches: true, fingerprintMatches: true } });
    const r = readout(run, outcome);
    expect(r.tone).toBe('good');
    expect(r.lines[0]).toBe('Spike B: MATCH');
    const text = r.lines.join('\n');
    expect(text).toContain(`competition seed 7 · 200 ticks · 2 inputs`);
    expect(text).toContain(`score: phone ${run.log.claimed.score}, server ${run.log.claimed.score}: same`);
    expect(text).toContain(`fingerprint: phone ${run.fingerprint}, server ${run.fingerprint}: same`);
    expect(text).toContain('server replay: 12 ms');
    expect(text).toContain('maths: phone and server round every function alike');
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
    const engines = await sendRun({ ...run, fingerprint: 'deadbeef', maths: { ...run.maths, sin: '00000000' } }, server());
    const here = judgeRun(run);
    if (!here.ok) throw new Error(here.message);
    expect(readout(run, engines, 'pending').lines.at(-1)).toBe('replaying here…');
    const text = readout(run, engines, here.verdict).lines.join('\n');
    expect(text).toContain('maths: phone and server round sin differently');
    expect(text).toContain(`replayed here: ends where this game did (${run.fingerprint}). The log is sound: the two engines differ`);
    // a recorder that missed a press: the device's own replay does not end where its game did either
    const missed = judgeRun({ ...run, fingerprint: 'deadbeef' });
    if (!missed.ok) throw new Error(missed.message);
    expect(readout(run, engines, missed.verdict).lines.at(-1)).toMatch(/^replayed here: ends at [0-9a-f]{8}, NOT where this game did\. The recorder is at fault, not the engines$/);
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
    expect(readout(run, refused).lines[0]).toBe('Spike B: REFUSED (version)');
    const down = await sendRun(run, () => Promise.reject(new Error('Load failed')));
    expect(down).toEqual({ kind: 'failed', message: 'Load failed' });
    expect(readout(run, down).lines.join(' ')).toContain(`phone: score ${run.log.claimed.score}, fingerprint ${run.fingerprint}`);
    const html = await sendRun(run, () => Promise.resolve({ status: 502, json: () => Promise.reject(new SyntaxError('Unexpected token <')) }));
    expect(html).toEqual({ kind: 'failed', message: 'HTTP 502: Unexpected token <' });
    expect(readout(run, null)).toMatchObject({ tone: 'wait' });
  });
});
