import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Mode } from '../game/modes';
import type { RunInput } from '../game/runlog';
import { Session } from '../game/session';
import { CHECKPOINT_TICKS, engineMathsProbe, judgeRun, mathsProbe, sessionFingerprint, type SpikeBody, type SpikeRun, type SpikeVerdict } from '../game/spike';
import { resolveHost } from './host';
import { SpikeReplay } from './spike-replay';

/** THROWAWAY with Spike B (reddit/docs/plan.md; issue #44). */

/** `mathsProbe()` wherever it runs: stdlib is built from exact operations only. A change here is a change to dmath.ts, and to SIM_VERSION. */
const SIM_MATHS_EVERYWHERE = { sin: '184a1247', cos: '865afe96', asin: '20946ef8', atan2: 'c363c42a', hypot: '0d6db618', pow: '13389685', log: '78f489ec', sqrt: '24142ed8' };

/** As it arrives at a server. */
const posted = (run: SpikeRun): SpikeBody => JSON.parse(JSON.stringify({ log: run.log, fingerprint: run.fingerprint, checkpoints: run.checkpoints, maths: run.maths, engineMaths: run.engineMaths })) as SpikeBody;

const judged = (body: SpikeBody) => {
  const r = judgeRun(body);
  if (!r.ok) throw new Error(`refused: ${r.message}`);
  return r.verdict;
};

/**
 * A game as the page runs it: frames of 0 to 3 ticks (a 120 Hz screen draws frames that move the sim no tick at all),
 * the watcher first in each frame, and the player's presses landing between frames. Played until the run ends.
 */
function playLive(mode: Mode, seed: number, opts: { demo?: boolean; finishAt?: number; before?: (s: Session) => void } = {}): { s: Session; runs: SpikeRun[]; watcher: SpikeReplay; replayHere: () => SpikeVerdict | null } {
  const s = new Session(mode, seed, true);
  opts.before?.(s);
  const runs: SpikeRun[] = [];
  let replayHere: () => SpikeVerdict | null = () => null;
  const watcher = new SpikeReplay(s, (run, here) => {
    runs.push(run);
    replayHere = here;
  });
  if (opts.demo) s.setDemo(true);
  const pad = ['away', 'walk_on', 'come_by_easy', 'lie_down_left', 'walk_on', 'come_by', 'away_easy', 'stand', 'lie_down'];
  const steps = [1, 0, 2, 1, 3, 0, 1];
  for (let f = 0; f < 40_000 && !runs.length; f++) {
    s.runTicks(steps[f % steps.length]!);
    watcher.frame();
    if (!opts.demo && f % 31 === 0) s.issue(pad[(f / 31) % pad.length]!); // some on a frame that moved no tick
    if (opts.finishAt !== undefined && s.runTick >= opts.finishAt && !s.state().finished) s.finishRun();
  }
  return { s, runs, watcher, replayHere: () => replayHere() };
}

describe('the run the game hands the host when it ends', () => {
  it('is handed over once, with the log, the live fingerprint and a checkpoint about every second', () => {
    const { s, runs, watcher } = playLive('competition', 7, { finishAt: 1500 });
    expect(runs).toHaveLength(1);
    const run = runs[0]!;
    expect(run.skipped).toBeNull();
    expect(run.log).toMatchObject({ mode: 'competition', seed: 7, upright: true, fresh: true, tuned: false });
    expect(run.log.claimed.finished).toBe(true);
    expect(run.log.inputs.at(-1)?.[1]).toBe('finish');
    expect(run.fingerprint).toMatch(/^[0-9a-f]{8}$/);
    expect(run.checkpoints.length).toBeGreaterThanOrEqual(Math.floor(run.log.ticks / CHECKPOINT_TICKS) - 1);
    expect(run.checkpoints.map((c) => c[0])).toEqual([...run.checkpoints.map((c) => c[0])].sort((a, b) => a - b));
    for (let i = 0; i < 20; i++) {
      s.runTicks(2);
      watcher.frame();
    }
    expect(runs).toHaveLength(1); // the game runs on behind the end card: still one
  }, 30_000);

  it('replays to the same result, final fingerprint and every checkpoint: a player\'s run', () => {
    const { runs } = playLive('competition', 7, { finishAt: 1500 });
    const v = judged(posted(runs[0]!));
    expect(v).toMatchObject({ matches: true, fingerprintMatches: true, same: true });
    expect(v.fingerprint).toBe(runs[0]!.fingerprint);
    expect(v.checkpoints).toEqual({ sent: runs[0]!.checkpoints.length, same: runs[0]!.checkpoints.length, lastSame: runs[0]!.checkpoints.at(-1)![0], firstDiff: null });
    expect(v.checkpoints.sent).toBeGreaterThan(15);
  }, 30_000);

  it('…and the demo handler\'s Competition, played to its own end, and a Pasture', () => {
    const comp = playLive('competition', 7, { demo: true });
    expect(comp.runs[0]!.log.claimed.finished).toBe(true);
    expect(judged(posted(comp.runs[0]!))).toMatchObject({ same: true, matches: true, fingerprintMatches: true });
    const pasture = playLive('pasture', 2026, { finishAt: 600 });
    const v = judged(posted(pasture.runs[0]!));
    expect(v).toMatchObject({ same: true, matches: true, fingerprintMatches: true });
    expect(v.checkpoints.same).toBe(v.checkpoints.sent);
  }, 60_000);

  it('with one input altered is a mismatch, and the checkpoints say where the two runs part', () => {
    const { runs } = playLive('competition', 7, { finishAt: 1500 });
    const body = posted(runs[0]!);
    const at = body.log.inputs.findIndex((i) => i[0] > 400 && i[1] === 'cmd' && i[2] === 'away');
    expect(at).toBeGreaterThan(0);
    const tick = body.log.inputs[at]![0];
    body.log.inputs[at] = [tick, 'cmd', 'come_by'] satisfies RunInput;
    const v = judged(body);
    expect(v.same).toBe(false);
    expect(v.fingerprintMatches).toBe(false);
    expect(v.checkpoints.firstDiff).not.toBeNull();
    expect(v.checkpoints.lastSame).not.toBeNull();
    // they agreed up to the altered press and parted within a few seconds of it
    expect(v.checkpoints.lastSame!).toBeLessThan(v.checkpoints.firstDiff!);
    expect(v.checkpoints.firstDiff!).toBeGreaterThan(tick);
    expect(v.checkpoints.firstDiff!).toBeLessThan(tick + 5 * CHECKPOINT_TICKS);
    expect(v.checkpoints.same).toBeLessThan(v.checkpoints.sent);
  }, 30_000);

  it('with a wrong fingerprint is a mismatch though the score is the same', () => {
    const { runs } = playLive('competition', 7, { finishAt: 900 });
    const body = posted(runs[0]!);
    body.fingerprint = body.fingerprint === '00000000' ? '00000001' : '00000000';
    expect(judged(body)).toMatchObject({ matches: true, fingerprintMatches: false, same: false });
    // one checkpoint off, the end the same: the paths differed on the way
    const drifted = posted(runs[0]!);
    drifted.checkpoints![3]![1] = 'ffffffff';
    const v = judged(drifted);
    expect(v).toMatchObject({ matches: true, fingerprintMatches: true, same: false });
    expect(v.checkpoints).toMatchObject({ firstDiff: drifted.checkpoints![3]![0], lastSame: drifted.checkpoints![2]![0] });
  }, 30_000);

  it('can be replayed on the device that played it, which then agrees with its own game', () => {
    const { runs, replayHere, s } = playLive('competition', 7, { finishAt: 700 });
    s.runTicks(50); // the game has run on since
    expect(replayHere()).toMatchObject({ same: true, fingerprint: runs[0]!.fingerprint, mathsDiffer: [] });
  });

  it('carries what the device\'s maths comes to, and the judge names the functions another engine rounds differently', () => {
    const { runs } = playLive('competition', 7, { finishAt: 200 });
    expect(runs[0]!.maths).toEqual(mathsProbe());
    expect(runs[0]!.engineMaths).toEqual(engineMathsProbe());
    expect(runs[0]!.sheep).toBe(8);
    expect(Object.keys(runs[0]!.maths)).toEqual(['sin', 'cos', 'asin', 'atan2', 'hypot', 'pow', 'log', 'sqrt']);
    const body = posted(runs[0]!);
    expect(judged(body)).toMatchObject({ mathsDiffer: [], engineMathsDiffer: [], sheep: 8, gaveUp: false, ticksReplayed: body.log.ticks });
    body.maths = { ...body.maths, sin: '00000000', atan2: '00000000' };
    body.engineMaths = { ...body.engineMaths, log: '00000000' };
    expect(judged(body)).toMatchObject({ mathsDiffer: ['sin', 'atan2'], engineMathsDiffer: ['log'], same: true }); // the run itself still agreed
  });

  it('the sim\'s maths is stdlib\'s, not the engine\'s: these fingerprints are the same in every engine', () => {
    // recorded in Node 24 on a Mac; Chrome, JavaScriptCore and a Linux Chrome give the same (reddit/docs/spike-b-playtest.md)
    expect(mathsProbe()).toEqual(SIM_MATHS_EVERYWHERE);
  });

  it('a replay that runs out of time stops and answers for the checkpoints it reached', () => {
    const { runs } = playLive('competition', 7, { finishAt: 900 });
    let looks = 0;
    const r = judgeRun(posted(runs[0]!), 1000, () => (looks++ < 6 ? 0 : 2000)); // the clock is read at the start, then every 60 ticks
    if (!r.ok) throw new Error(r.message);
    expect(r.verdict).toMatchObject({ gaveUp: true, ticksReplayed: 360, replayed: null, matches: null, fingerprint: null, fingerprintMatches: null, same: true, sheep: 8 });
    expect(r.verdict.checkpoints).toMatchObject({ same: r.verdict.checkpoints.sent, firstDiff: null });
    expect(r.verdict.checkpoints.sent).toBeGreaterThanOrEqual(5);
    expect(r.verdict.checkpoints.lastSame).toBeLessThanOrEqual(360);
  });

  it('a bare run log is judged on its score alone', () => {
    const { runs } = playLive('competition', 7, { finishAt: 600 });
    expect(judged({ log: runs[0]!.log })).toMatchObject({ matches: true, claimedFingerprint: null, fingerprintMatches: null, same: true, mathsDiffer: null, engineMathsDiffer: null, checkpoints: { sent: 0, same: 0, lastSame: null, firstDiff: null } });
  });

  it('a live session\'s fingerprint is the replay\'s own', () => {
    const s = new Session('competition', 7, true);
    s.issue('away');
    s.runTicks(300);
    expect(judged({ log: s.runLog() }).fingerprint).toBe(sessionFingerprint(s));
  });
});

describe('a run that would be refused', () => {
  it('there is none in play any more: a run begun with restart or "new" is on a new sim and is handed over like any other', () => {
    const s = new Session('competition', 7, true);
    const runs: SpikeRun[] = [];
    const watcher = new SpikeReplay(s, (run) => runs.push(run));
    const frames = (n: number) => {
      for (let i = 0; i < n; i++) {
        s.runTicks(2);
        watcher.frame();
      }
    };
    frames(100);
    s.restart();
    frames(100);
    s.finishRun();
    frames(2);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ skipped: null, log: { fresh: true, ticks: 202 } }); // a restart begins on a new sim (issue #46): it is sent like any run
    expect(runs[0]!.checkpoints[0]![0]).toBe(CHECKPOINT_TICKS); // counted from the restart
    s.setSeed(9);
    frames(40);
    s.finishRun();
    frames(1);
    expect(runs[1]).toMatchObject({ skipped: null, log: { seed: 9, fresh: true } });
    s.setMode('competition', 11); // the start menu
    frames(40);
    s.finishRun();
    frames(1);
    expect(runs).toHaveLength(3);
    expect(runs[2]).toMatchObject({ skipped: null, log: { seed: 11, fresh: true, ticks: 82 } });
    expect(judged(posted(runs[2]!)).same).toBe(true);
  });

  it('played on params changed by hand is marked tuned', () => {
    const { runs } = playLive('competition', 7, { finishAt: 120, before: (s) => (s.params.dogSpeed = 999) });
    expect(runs[0]!.skipped).toBe('tuned');
  });
});

describe('the website', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is handed the run and does nothing with it: no request, nothing on the page', () => {
    const fetched = vi.fn(() => Promise.reject(new Error('the game called a server')));
    vi.stubGlobal('fetch', fetched);
    const host = resolveHost();
    const s = new Session('competition', 7, false);
    const handed = vi.spyOn(host, 'spikeRunEnded');
    const watcher = new SpikeReplay(s, (run, here) => host.spikeRunEnded(run, here));
    s.runTicks(90);
    watcher.frame();
    s.finishRun();
    watcher.frame();
    expect(handed).toHaveBeenCalledTimes(1);
    expect(handed.mock.results[0]?.value).toBeUndefined();
    expect(fetched).not.toHaveBeenCalled();
  });

  it('is not stopped by a host whose function throws', () => {
    const s = new Session('competition', 7, false);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const watcher = new SpikeReplay(s, () => {
      throw new Error('no network');
    });
    s.finishRun();
    expect(() => watcher.frame()).not.toThrow();
    expect(() => watcher.frame()).not.toThrow();
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});
