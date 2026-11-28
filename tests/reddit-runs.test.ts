import { beforeAll, describe, expect, it, vi } from 'vitest';
import { checkRun } from '../reddit/app/src/server/core/run-check';
import { boardKey, boardScore, checkpointRun, dayRun, finishRun, LEADERS, memoryStore, playersKey, replayWithin, runKey, startRun, verifyOnRequest, verifyRun, type RunDeps, type StoredRun } from '../reddit/app/src/server/core/runs';
import { dailyCourse } from '../src/game/daily';
import { MAX_RUN_TICKS, MIN_WIN_TICKS } from '../src/game/day-run';
import { SIM_VERSION, type RunLog } from '../src/game/runlog';
import { Session } from '../src/game/session';

/**
 * The day's scored run on the server (reddit/docs/plan.md, M5), against a store in memory: reddit/app's core imports
 * nothing from Devvit. The routes that hand it Reddit's Redis are thin (reddit/app/src/server/routes/run.ts).
 */
const DAY = dailyCourse(4);
const COURSE = DAY.pasture;

/** A run of the day's course as a player's page records it: a few commands, then ended as it stands (F). */
function play(ticks = 240, finish = true): RunLog {
  const s = new Session('pasture', COURSE.seed, true, COURSE.sheep);
  s.issue('that_ll_do');
  s.issue('away');
  s.runTicks(Math.floor(ticks / 2));
  s.issue('walk_on');
  s.runTicks(ticks - Math.floor(ticks / 2));
  if (finish) s.finishRun();
  return s.runLog();
}

let run: RunLog;
let part: RunLog;
beforeAll(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  run = play();
  part = play(120, false);
});

function server() {
  const store = memoryStore();
  const asked: [number, string][] = [];
  let clock = 1_000;
  const deps: RunDeps = { store, schedule: (day, userId) => Promise.resolve(void asked.push([day, userId])), now: () => clock++ };
  const stored = async (userId: string) => JSON.parse((await store.get(runKey(DAY.day, userId))) ?? 'null') as StoredRun | null;
  const board = () => store.zRange(boardKey(DAY.day), 0, -1, { by: 'rank', reverse: true });
  return { store, deps, asked, stored, board };
}

describe('the run check: shape and bounds', () => {
  it("takes a run of the day's course as the game records it, finished or still under way", () => {
    expect(checkRun(run, COURSE, true)).toEqual({ ok: true, log: run });
    expect(checkRun(part, COURSE, false).ok).toBe(true);
    expect(checkRun(JSON.parse(JSON.stringify(run)), COURSE, true).ok).toBe(true); // as it arrives over the wire
  });

  it('refuses what is not such a run, each for its reason', () => {
    const cmd = run.inputs.findIndex((i) => i[1] === 'cmd' && i[0] > 0);
    const withInput = (input: unknown, at = cmd): RunLog => ({ ...run, inputs: run.inputs.map((i, k) => (k === at ? (input as RunLog['inputs'][number]) : i)) });
    const cases: [string, unknown, boolean?][] = [
      ['bad-log', null],
      ['bad-log', 'a run'],
      ['bad-log', { hello: 'sheep' }],
      ['version', { ...run, simVersion: SIM_VERSION + 1 }],
      ['course', { ...run, seed: run.seed + 1 }],
      ['course', { ...run, sheep: COURSE.sheep === 80 ? 79 : 80 }],
      ['course', { ...run, sheep: undefined }],
      ['course', { ...run, mode: 'competition' }],
      ['course', { ...run, upright: false }],
      ['not-fresh', { ...run, fresh: false }],
      ['tuned', { ...run, tuned: true }],
      ['demo', { ...run, demo: true }],
      ['bad-log', { ...run, ticks: 1.5 }],
      ['too-long', { ...run, ticks: MAX_RUN_TICKS + 1 }],
      ['inputs', withInput([run.inputs[cmd]![0], 'cmd', 'run_off', { angle: 1 }])], // the easter eggs' verb: no pad sends it
      ['inputs', withInput([run.inputs[cmd]![0], 'cmd', 'fetch'])],
      ['inputs', withInput([run.inputs[cmd]![0], 'cmd', 'away', { time: 3 }])],
      ['inputs', withInput([run.inputs[cmd]![0], 'teleport'])],
      ['inputs', withInput([run.ticks + 1, 'cmd', 'away'])],
      ['inputs', withInput([0, 'cmd', 'away'], run.inputs.length - 1)], // out of order
      ['inputs', withInput('away')],
      ['inputs', withInput([run.inputs[cmd]![0], 'takeThese', 2])],
      ['bad-log', { ...run, claimed: { ...run.claimed, score: -1 } }],
      ['bad-log', { ...run, claimed: { ...run.claimed, score: 1.5 } }],
      ['bad-log', { ...run, claimed: { ...run.claimed, penned: COURSE.sheep + 1 } }],
      ['bad-log', { ...run, claimed: { ...run.claimed, bust: true, score: 10 } }],
      ['not-finished', part, true],
    ];
    for (const [reason, log, final] of cases) {
      const r = checkRun(log, COURSE, final ?? true);
      expect(r.ok ? 'taken' : r.reason, JSON.stringify(log)?.slice(0, 80)).toBe(reason);
    }
  });

  it('the time floor: a win in under 10 seconds is refused; there is no ceiling on the score', () => {
    expect(MIN_WIN_TICKS).toBe(600);
    const won = (ticks: number, score: number): RunLog => ({ ...run, ticks, inputs: run.inputs.filter((i) => i[0] <= ticks), claimed: { score, penned: COURSE.sheep, finished: true, won: true, bust: false } });
    const fast = checkRun(won(MIN_WIN_TICKS - 1, 5000), COURSE, true);
    expect(fast.ok ? 'taken' : fast.reason).toBe('too-fast');
    expect(checkRun(won(MIN_WIN_TICKS, 5000), COURSE, true).ok).toBe(true);
    expect(checkRun(won(MIN_WIN_TICKS, 4_000_000_000), COURSE, true).ok).toBe(true); // the leaders' replay is the guard on the score
    expect(checkRun({ ...run, ticks: 30, inputs: [] }, COURSE, true).ok).toBe(true); // a short run that was not won is fine
  });
});

describe('one scored run a day', () => {
  it('an attempt is unused until it is started, and can be started once', async () => {
    const { deps, stored } = server();
    expect(await dayRun(deps, DAY.day, COURSE, 't2_a')).toEqual({ state: 'unused' });
    expect(await dayRun(deps, DAY.day, COURSE, undefined)).toEqual({ state: 'logged-out' }); // not logged in: no attempt, and told so (plan M14)
    expect(await startRun(deps, DAY.day, 't2_a', 'Ann')).toEqual({ scored: true });
    expect(await startRun(deps, DAY.day, 't2_a', 'Ann')).toEqual({ scored: false, reason: 'spent' });
    expect(await stored('t2_a')).toMatchObject({ state: 'started', userId: 't2_a', username: 'Ann', verified: false });
    expect(await startRun(deps, DAY.day, 't2_b', 'Bob')).toEqual({ scored: true }); // another player's is their own
    expect(await startRun(deps, DAY.day + 1, 't2_a', 'Ann')).toEqual({ scored: true }); // and so is another day's
  });

  it('two starts at the same moment spend it once', async () => {
    const { deps } = server();
    const both = await Promise.all([startRun(deps, DAY.day, 't2_a', 'Ann'), startRun(deps, DAY.day, 't2_a', 'Ann')]);
    expect(both.filter((r) => r.scored)).toHaveLength(1);
  });

  it('the finished run is stored with its log and listed with its claimed score, unverified', async () => {
    const { deps, stored, board, store } = server();
    await startRun(deps, DAY.day, 't2_a', 'Ann');
    expect(await finishRun(deps, DAY.day, COURSE, 't2_a', run)).toEqual({ scored: true, rank: 1, of: 1 });
    const kept = await stored('t2_a');
    expect(kept).toMatchObject({ state: 'finished', verified: false, summary: { score: run.claimed.score, ticks: run.ticks } });
    expect(kept!.log).toEqual(run);
    expect(await board()).toEqual([{ member: 't2_a', score: boardScore(run.claimed.score, run.ticks) }]);
    expect(store.keys().sort()).toEqual([boardKey(DAY.day), playersKey(DAY.day), runKey(DAY.day, 't2_a'), 'streak:pasture:t2_a'].sort()); // the last is M11's: the day, for the streak
    expect(runKey(4, 't2_a')).toBe('day:4:pasture:run:t2_a'); // the plan's keys (section 5)
    expect(boardKey(4)).toBe('day:4:pasture:board');
    expect(await dayRun(deps, DAY.day, COURSE, 't2_a')).toEqual({ state: 'spent', score: run.claimed.score });
    // a second hand-in, and a start, change nothing
    expect(await finishRun(deps, DAY.day, COURSE, 't2_a', { ...run, claimed: { ...run.claimed, score: 9e9 } })).toEqual({ scored: false, reason: 'practice' });
    expect(await startRun(deps, DAY.day, 't2_a', 'Ann')).toMatchObject({ scored: false });
    expect((await stored('t2_a'))!.summary!.score).toBe(run.claimed.score);
  });

  it('a run with no open attempt is practice: nothing is kept', async () => {
    const { deps, store } = server();
    expect(await finishRun(deps, DAY.day, COURSE, 't2_a', run)).toEqual({ scored: false, reason: 'practice' });
    expect(await checkpointRun(deps, DAY.day, COURSE, 't2_a', part)).toEqual({ ok: false, reason: 'no-open-run' });
    expect(store.keys()).toEqual([]);
  });

  it('a finished log that does not pass the check spends the attempt and lists nothing', async () => {
    const { deps, stored, board } = server();
    await startRun(deps, DAY.day, 't2_a', 'Ann');
    expect(await finishRun(deps, DAY.day, COURSE, 't2_a', { ...run, tuned: true })).toEqual({ scored: false, reason: 'tuned' });
    expect(await stored('t2_a')).toMatchObject({ state: 'refused', refused: 'tuned' });
    expect(await board()).toEqual([]);
    expect(await dayRun(deps, DAY.day, COURSE, 't2_a')).toEqual({ state: 'spent' });
  });

  it('a tie on points goes to the shorter run; places count from the best', async () => {
    const { deps } = server();
    const longer = { ...run, ticks: run.ticks + 600 };
    const better = { ...run, claimed: { ...run.claimed, score: run.claimed.score + 50 } };
    for (const id of ['t2_a', 't2_b', 't2_c']) await startRun(deps, DAY.day, id, id);
    expect(await finishRun(deps, DAY.day, COURSE, 't2_a', longer)).toMatchObject({ rank: 1, of: 1 });
    expect(await finishRun(deps, DAY.day, COURSE, 't2_b', run)).toMatchObject({ rank: 1, of: 2 });
    expect(await finishRun(deps, DAY.day, COURSE, 't2_c', better)).toMatchObject({ rank: 1, of: 3 });
    expect(boardScore(100, 500)).toBeGreaterThan(boardScore(100, 501));
    expect(boardScore(100, 0)).toBeLessThan(101);
    expect(boardScore(100, MAX_RUN_TICKS)).toBe(100);
  });
});

describe('a run closed mid-way counts as it stands', () => {
  it('checkpoints replace one another, never backwards, and only while the run is open', async () => {
    const { deps, stored } = server();
    await startRun(deps, DAY.day, 't2_a', 'Ann');
    const early = play(60, false);
    expect(await checkpointRun(deps, DAY.day, COURSE, 't2_a', part)).toEqual({ ok: true });
    expect(await checkpointRun(deps, DAY.day, COURSE, 't2_a', early)).toEqual({ ok: true }); // arrived late
    expect((await stored('t2_a'))!.log!.ticks).toBe(part.ticks);
    expect(await checkpointRun(deps, DAY.day, COURSE, 't2_a', { ...part, tuned: true })).toEqual({ ok: false, reason: 'tuned' });
    await finishRun(deps, DAY.day, COURSE, 't2_a', run);
    expect(await checkpointRun(deps, DAY.day, COURSE, 't2_a', part)).toEqual({ ok: false, reason: 'no-open-run' });
    expect((await stored('t2_a'))!.log).toEqual(run);
  });

  it("the next time the player's day is asked for, the open run is listed with what its last checkpoint had", async () => {
    const { deps, stored, board } = server();
    await startRun(deps, DAY.day, 't2_a', 'Ann');
    await checkpointRun(deps, DAY.day, COURSE, 't2_a', part);
    expect(await dayRun(deps, DAY.day, COURSE, 't2_a')).toEqual({ state: 'spent', score: part.claimed.score });
    expect(await stored('t2_a')).toMatchObject({ state: 'abandoned', summary: { score: part.claimed.score, ticks: part.ticks } });
    expect(await board()).toHaveLength(1);
    expect(await finishRun(deps, DAY.day, COURSE, 't2_a', run)).toEqual({ scored: false, reason: 'practice' }); // too late
    expect(await startRun(deps, DAY.day, 't2_a', 'Ann')).toMatchObject({ scored: false });
  });

  it('closed before any checkpoint, the attempt is spent on nothing', async () => {
    const { deps, stored, board } = server();
    await startRun(deps, DAY.day, 't2_a', 'Ann');
    expect(await dayRun(deps, DAY.day, COURSE, 't2_a')).toEqual({ state: 'spent' });
    expect(await stored('t2_a')).toMatchObject({ state: 'refused', refused: 'no-checkpoint' });
    expect(await board()).toEqual([]);
  });
});

describe('the replay: the leaders, and on request', () => {
  it('a run that lands among the leaders is asked to be replayed, in the background; submission replays nothing', async () => {
    const { deps, asked, stored } = server();
    await startRun(deps, DAY.day, 't2_a', 'Ann');
    const began = performance.now();
    await finishRun(deps, DAY.day, COURSE, 't2_a', { ...run, ticks: MAX_RUN_TICKS, claimed: { ...run.claimed } });
    expect(performance.now() - began).toBeLessThan(200); // 20,000 ticks of 80 sheep would be seconds
    expect(asked).toEqual([[DAY.day, 't2_a']]);
    expect((await stored('t2_a'))!.verified).toBe(false);
  });

  it(`only the first ${LEADERS} are: the eleventh best run stays on bounds`, async () => {
    const { deps, asked } = server();
    expect(LEADERS).toBe(10);
    for (let i = 0; i < 12; i++) {
      await startRun(deps, DAY.day, `t2_${i}`, `p${i}`);
      // each a little worse than the one before: the 11th and 12th land outside the leaders
      await finishRun(deps, DAY.day, COURSE, `t2_${i}`, { ...run, claimed: { ...run.claimed, score: 1_000_000 - i } });
    }
    expect(asked.map(([, id]) => id)).toEqual(Array.from({ length: 10 }, (_, i) => `t2_${i}`));
  });

  it("an honest run replays to its claim and is verified; the board keeps the replay's score", async () => {
    const { deps, stored, board } = server();
    await startRun(deps, DAY.day, 't2_a', 'Ann');
    await finishRun(deps, DAY.day, COURSE, 't2_a', run);
    const v = await verifyRun(deps, DAY.day, 't2_a');
    expect(v).toMatchObject({ ok: true, day: DAY.day, username: 'Ann', state: 'finished', outcome: 'match', verified: true, claimed: run.claimed.score, replayed: run.claimed.score, ticks: run.ticks, ticksReplayed: run.ticks });
    expect(await stored('t2_a')).toMatchObject({ verified: true, verify: { outcome: 'match' }, summary: { score: run.claimed.score } });
    expect((await board())[0]!.score).toBe(boardScore(run.claimed.score, run.ticks));
  });

  it("an invented score is replaced by the replay's own, and the run falls to its true place", async () => {
    const { deps, stored, board, asked } = server();
    await startRun(deps, DAY.day, 't2_liar', 'Liar');
    await startRun(deps, DAY.day, 't2_b', 'Bob');
    const honest = { ...run, claimed: { ...run.claimed } };
    await finishRun(deps, DAY.day, COURSE, 't2_b', honest);
    await finishRun(deps, DAY.day, COURSE, 't2_liar', { ...part, ticks: part.ticks, claimed: { ...part.claimed, score: 99_000_000, finished: true } });
    expect((await board())[0]!.member).toBe('t2_liar'); // on bounds, for the moment before its replay
    asked.length = 0;
    const v = await verifyRun(deps, DAY.day, 't2_liar');
    expect(v).toMatchObject({ ok: true, outcome: 'mismatch', verified: true, claimed: 99_000_000, replayed: part.claimed.score });
    expect((await stored('t2_liar'))!.summary!.score).toBe(part.claimed.score);
    const now = await board();
    expect(now.find((m) => m.member === 't2_liar')!.score).toBe(boardScore(part.claimed.score, part.ticks));
    expect(asked).toEqual([[DAY.day, 't2_b']]); // and the next leader no replay was tried on is asked for
  });

  it('a replay that reaches the time limit stops: the run stays listed and unverified, and the server says so', async () => {
    const { deps, stored, board } = server();
    await startRun(deps, DAY.day, 't2_a', 'Ann');
    await finishRun(deps, DAY.day, COURSE, 't2_a', run);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    let looks = 0;
    const v = await verifyRun(deps, DAY.day, 't2_a', 1000, () => (looks++ < 1 ? 0 : 5000)); // the clock jumps past the budget
    expect(v).toMatchObject({ ok: true, outcome: 'out-of-time', verified: false, replayed: null, claimed: run.claimed.score, ticksReplayed: 60 });
    expect(warn.mock.calls.map((c) => String(c[0])).join('\n')).toMatch(/\[verify\] day 4: .*RAN OUT OF TIME at tick 60/);
    expect(await stored('t2_a')).toMatchObject({ verified: false, verify: { outcome: 'out-of-time' }, summary: { score: run.claimed.score } });
    expect(await board()).toEqual([{ member: 't2_a', score: boardScore(run.claimed.score, run.ticks) }]);
    expect(replayWithin(run, Infinity).replay).toMatchObject({ ok: true, matches: true });
  });

  it('a run closed mid-way replays too, to what its checkpoint had', async () => {
    const { deps } = server();
    await startRun(deps, DAY.day, 't2_a', 'Ann');
    await checkpointRun(deps, DAY.day, COURSE, 't2_a', part);
    await dayRun(deps, DAY.day, COURSE, 't2_a');
    expect(await verifyRun(deps, DAY.day, 't2_a')).toMatchObject({ ok: true, state: 'abandoned', outcome: 'match', verified: true });
  });

  it('`verify a run`: only for a player on the diagnostics list; by name, any case, or their own with none', async () => {
    const { deps } = server();
    await startRun(deps, DAY.day, 't2_a', 'Ann');
    await finishRun(deps, DAY.day, COURSE, 't2_a', run);
    await startRun(deps, DAY.day, 't2_k', 'Kevin');
    await finishRun(deps, DAY.day, COURSE, 't2_k', run);
    const kevin = { userId: 't2_k', username: 'Kevin' };
    const list = 'kevin, someone_else';
    expect(await verifyOnRequest(deps, list, { userId: 't2_a', username: 'Ann' }, DAY.day, 'Kevin')).toMatchObject({ ok: false, reason: 'not-allowed' });
    expect(await verifyOnRequest(deps, list, { userId: undefined, username: undefined }, DAY.day, '')).toMatchObject({ ok: false, reason: 'not-allowed' });
    expect(await verifyOnRequest(deps, '', kevin, DAY.day, '')).toMatchObject({ ok: false, reason: 'not-allowed' }); // an empty list allows nobody
    expect(await verifyOnRequest(deps, list, kevin, DAY.day, 'u/ANN')).toMatchObject({ ok: true, username: 'Ann', outcome: 'match' });
    expect(await verifyOnRequest(deps, list, kevin, DAY.day, '  ')).toMatchObject({ ok: true, username: 'Kevin', outcome: 'match' });
    expect(await verifyOnRequest(deps, list, kevin, DAY.day, 'nobody')).toMatchObject({ ok: false, reason: 'no-run' });
    expect(await verifyOnRequest(deps, list, kevin, DAY.day + 1, 'ann')).toMatchObject({ ok: false, reason: 'no-run' });
    expect(await verifyOnRequest(deps, list, kevin, 'today', 'ann')).toMatchObject({ ok: false, reason: 'bad-request' });
  });
});
