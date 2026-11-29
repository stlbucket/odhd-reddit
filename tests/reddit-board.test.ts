import { beforeAll, describe, expect, it, vi } from 'vitest';
import { board as askBoard, boardRun as askBoardRun, BOARD_URL } from '../reddit/app/src/host/board';
import { boardOf, boardRunAt, dayBoardRun, titlesOf, topAsked } from '../reddit/app/src/server/core/board';
import { boardKey, boardScore, memoryStore, runKey, type RunStore, type StoredRun } from '../reddit/app/src/server/core/runs';
import { dailyCourse } from '../src/game/daily';
import { BOARD_FULL, BOARD_PAGE, BOARD_TOP, type Board } from '../src/game/day-run';
import { courseTitles, rankName } from '../src/game/rank';
import { SIM_VERSION, type RunLog } from '../src/game/runlog';
import { Session } from '../src/game/session';
import { RANKS } from '../src/game/sim/settings';

/**
 * The day's board on the server (reddit/docs/plan.md, M6), against a store in memory: reddit/app's core imports
 * nothing from Devvit. The route that hands it Reddit's Redis is thin (reddit/app/src/server/routes/board.ts).
 */
const DAY = dailyCourse(4);
const title = (score: number): string => `title of ${score}`;

beforeAll(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
});

/** A store with these runs listed as M5 lists them: name, points, ticks, verified. */
async function listed(runs: [string, number, number?, boolean?][]) {
  const store = memoryStore();
  for (const [name, score, ticks = 3000, verified = false] of runs) {
    const run: StoredRun = { state: 'finished', userId: `t2_${name}`, username: name, startedAt: 0, verified, summary: { score, penned: 0, ticks, won: score > 0, bust: false } };
    await store.set(runKey(DAY.day, run.userId), JSON.stringify(run));
    await store.zAdd(boardKey(DAY.day), { member: run.userId, score: boardScore(score, ticks) });
  }
  return store;
}

describe("the day's board", () => {
  it('an empty day has an empty board', async () => {
    expect(await boardOf(memoryStore(), DAY.day, 't2_a', title)).toEqual({ day: DAY.day, of: 0, top: [], you: null });
  });

  it('lists the best five, the best first, each with its place, name, title, points and whether it was replayed', async () => {
    const store = await listed([['a', 100], ['b', 700, 3000, true], ['c', 300], ['d', 900], ['e', 500], ['f', 200], ['g', 800]]);
    const b = await boardOf(store, DAY.day, undefined, title);
    expect(BOARD_TOP).toBe(5);
    expect(b.of).toBe(7);
    expect(b.top.map((r) => [r.rank, r.username, r.score])).toEqual([[1, 'd', 900], [2, 'g', 800], [3, 'b', 700], [4, 'e', 500], [5, 'c', 300]]);
    expect(b.top[2]).toEqual({ rank: 3, username: 'b', title: 'title of 700', score: 700, ticks: 3000, verified: true, you: false });
    expect(b.top.filter((r) => r.verified).length).toBe(1);
    expect(b.you).toBeNull(); // nobody is asking
  });

  it('of two runs with the same points the shorter is ahead', async () => {
    const b = await boardOf(await listed([['slow', 500, 9000], ['fast', 500, 2000]]), DAY.day, undefined, title);
    expect(b.top.map((r) => r.username)).toEqual(['fast', 'slow']);
  });

  it("the asker's own row is marked among the best, or added below them with its place", async () => {
    const store = await listed([['a', 100], ['b', 700], ['c', 300], ['d', 900], ['e', 500], ['f', 200], ['g', 800]]);
    const high = await boardOf(store, DAY.day, 't2_g', title);
    expect(high.you).toMatchObject({ rank: 2, username: 'g', you: true });
    expect(high.top.filter((r) => r.you).map((r) => r.username)).toEqual(['g']);
    const low = await boardOf(store, DAY.day, 't2_a', title);
    expect(low.top.some((r) => r.you)).toBe(false);
    expect(low.you).toEqual({ rank: 7, username: 'a', title: 'title of 100', score: 100, ticks: 3000, verified: false, you: true });
    expect((await boardOf(store, DAY.day, 't2_nobody', title)).you).toBeNull();
  });

  it('a run of no points is on no board: no row, not counted, and its player has no place', async () => {
    const store = await listed([['bust', 0], ['a', 100], ['closed', 0, 120], ['b', 1], ['gone', 0, 19000]]);
    const b = await boardOf(store, DAY.day, 't2_bust', title);
    expect(b.of).toBe(2);
    expect(b.top.map((r) => [r.rank, r.username])).toEqual([[1, 'a'], [2, 'b']]);
    expect(b.you).toBeNull();
    expect((await boardOf(store, DAY.day, 't2_b', title)).you).toMatchObject({ rank: 2 });
    // nothing but runs of no points: an empty board
    expect(await boardOf(await listed([['x', 0], ['y', 0]]), DAY.day, 't2_x', title)).toEqual({ day: DAY.day, of: 0, top: [], you: null });
  });

  it('counts the runs of no points in a big day without reading the whole set, and never asks the store in reverse', async () => {
    const runs: [string, number][] = [];
    for (let i = 0; i < 300; i++) runs.push([`z${i}`, 0]);
    for (let i = 0; i < 200; i++) runs.push([`p${i}`, 10 + i]);
    const inner = await listed(runs);
    let ranges = 0;
    const store: RunStore = {
      ...inner,
      zRange: (key, start, stop, options) => {
        ranges++;
        expect(options).toEqual({ by: 'rank', reverse: false });
        expect(stop - start).toBeLessThan(BOARD_TOP);
        return inner.zRange(key, start, stop, options);
      },
    };
    const b = await boardOf(store, DAY.day, 't2_p0', title);
    expect(b.of).toBe(200);
    expect(b.top[0]).toMatchObject({ rank: 1, username: 'p199', score: 209 });
    expect(b.you).toMatchObject({ rank: 200, username: 'p0' });
    expect(ranges).toBeLessThan(15);
  });
});

describe("a row's title", () => {
  it("is the game's own: what the page names for that score on the day's course", () => {
    const sim = new Session('pasture', DAY.pasture.seed, true, DAY.pasture.sheep).sim as unknown as { p: Record<string, number>; run: { reference: number } };
    const titles = titlesOf(DAY.day, DAY.pasture);
    const ref = sim.run.reference;
    expect(ref).toBeGreaterThan(0);
    for (const score of [0, 1, Math.round(ref * 0.2), ref, ref * 3, ref * 10]) expect(titles(score)).toBe(rankName(sim, score));
    expect(titles(1)).toBe(RANKS[0]);
    expect(titles(ref)).toBe('Trial Champion');
    expect(titles(ref * 10)).toBe('A Flock to Talk About');
    expect(courseTitles('pasture', DAY.pasture.seed, true, DAY.pasture.sheep)(ref)).toBe('Trial Champion');
  });
});

describe("Reddit's host asks for the board", () => {
  const board: Board = { day: 4, of: 2, top: [{ rank: 1, username: 'a', title: 'Drover', score: 9, ticks: 1, verified: true, you: false }, { rank: 2, username: 'b', title: 'Farmhand', score: 3, ticks: 1, verified: false, you: true }], you: { rank: 2, username: 'b', title: 'Farmhand', score: 3, ticks: 1, verified: false, you: true } };
  const answering = (body: unknown, ok = true) => vi.fn(() => Promise.resolve({ ok, json: () => Promise.resolve(body) }));

  it('asks for the best ten for the trophy button, and the server gives ten', async () => {
    const fetcher = answering({ board });
    expect(await askBoard(4, fetcher, BOARD_FULL)).toEqual(board);
    expect(fetcher).toHaveBeenCalledWith(`${BOARD_URL}?top=10`, { cache: 'no-store' });
    expect(BOARD_FULL).toBe(10);
    expect([topAsked('10'), topAsked('3'), topAsked('500'), topAsked(undefined), topAsked(''), topAsked('0'), topAsked('2.5'), topAsked('ten')]).toEqual([10, 3, BOARD_PAGE, 5, 5, 5, 5, 5]);
    const runs: [string, number][] = [];
    for (let i = 0; i < 14; i++) runs.push([`p${i}`, 10 + i]);
    const b = await boardOf(await listed(runs), DAY.day, 't2_p0', title, topAsked('10'));
    expect(b.top.map((r) => r.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(b.top[0]!.score).toBe(23);
    expect(b.you).toMatchObject({ rank: 14 });
  });

  it('gets the board of its day from /api/board', async () => {
    const fetcher = answering({ board });
    expect(await askBoard(4, fetcher)).toEqual(board);
    expect(fetcher).toHaveBeenCalledWith(BOARD_URL, { cache: 'no-store' });
    expect(BOARD_URL).toBe('/api/board');
  });

  it('anything else is no board, and nothing throws', async () => {
    expect(await askBoard(5, answering({ board }))).toBeNull(); // another day's
    expect(await askBoard(4, answering({ board: null }))).toBeNull();
    expect(await askBoard(4, answering('ok'))).toBeNull();
    expect(await askBoard(4, answering({ board }, false))).toBeNull();
    expect(await askBoard(4, answering({ board: { ...board, top: [{ rank: 'first' }] } }))).toBeNull();
    expect(await askBoard(4, vi.fn(() => Promise.reject(new Error('down'))))).toBeNull();
  });
});

/** Watch a run of a board (plan S2, owner 2026-11-28): the log of the run at a place, asked with the row's name. */
describe("a board's run, to watch it", () => {
  const log = (seed: number): RunLog => ({ ...new Session('pasture', seed).runLog(), simVersion: SIM_VERSION });

  /** Three runs with logs, `a` the best; `t2_me` has played the day's run when `played`. */
  async function withLogs(played = true) {
    const store = await listed([['a', 900], ['b', 500], ['c', 0]]);
    for (const [name, seed] of [['a', 1], ['b', 2], ['c', 3]] as const) {
      const key = runKey(DAY.day, `t2_${name}`);
      await store.set(key, JSON.stringify({ ...(JSON.parse((await store.get(key))!) as StoredRun), log: log(seed) }));
    }
    if (played) await store.set(runKey(DAY.day, 't2_me'), JSON.stringify({ state: 'finished', userId: 't2_me', username: 'me', startedAt: 0, verified: false } satisfies StoredRun));
    return store;
  }
  const at = (store: RunStore, rank: unknown, name: unknown) => boardRunAt(store, boardKey(DAY.day), (m) => runKey(DAY.day, m), rank, name);

  it('gives the log of the run at a place, to its own name only', async () => {
    const store = await withLogs();
    expect((await at(store, 1, 'a'))?.seed).toBe(1);
    expect((await at(store, 2, 'b'))?.seed).toBe(2);
    expect(await at(store, 1, 'b')).toBeNull(); // the board moved since it was read
    expect(await at(store, 3, 'c')).toBeNull(); // a run of no points is on no board
    for (const rank of [0, 4, 1.5, '1', undefined]) expect(await at(store, rank, 'a')).toBeNull();
    expect(await at(store, 1, undefined)).toBeNull();
  });

  it('gives none of another version of the sim, and none with no log', async () => {
    const store = await withLogs();
    const key = runKey(DAY.day, 't2_a');
    const run = JSON.parse((await store.get(key))!) as StoredRun;
    await store.set(key, JSON.stringify({ ...run, log: { ...run.log, simVersion: SIM_VERSION - 1 } }));
    expect(await at(store, 1, 'a')).toBeNull();
    await store.set(key, JSON.stringify({ ...run, log: undefined }));
    expect(await at(store, 1, 'a')).toBeNull();
  });

  it("the day's: only once the asker's own run is played; a visitor who is not logged in may watch", async () => {
    expect(await dayBoardRun(await withLogs(false), DAY.day, 't2_me', 1, 'a')).toBeNull();
    const store = await withLogs();
    expect((await dayBoardRun(store, DAY.day, 't2_me', 1, 'a'))?.seed).toBe(1);
    expect((await dayBoardRun(store, DAY.day, undefined, 1, 'a'))?.seed).toBe(1);
    await store.set(runKey(DAY.day, 't2_me'), JSON.stringify({ state: 'started', userId: 't2_me', username: 'me', startedAt: 0, verified: false } satisfies StoredRun));
    expect(await dayBoardRun(store, DAY.day, 't2_me', 1, 'a')).toBeNull(); // under way
  });

  it('the host asks /api/board/run, and anything but a log is none', async () => {
    const answering = (body: unknown, ok = true) => vi.fn(() => Promise.resolve({ ok, json: () => Promise.resolve(body) }));
    const fetcher = answering({ log: log(7) });
    expect((await askBoardRun(2, 'a b', fetcher))?.seed).toBe(7);
    expect(fetcher).toHaveBeenCalledWith(`${BOARD_URL}/run?rank=2&name=a%20b`, { cache: 'no-store' });
    expect(await askBoardRun(2, 'a', answering({ log: null }))).toBeNull();
    expect(await askBoardRun(2, 'a', answering({ log: { ticks: 3 } }))).toBeNull();
    expect(await askBoardRun(2, 'a', answering({ log: log(7) }, false))).toBeNull();
    expect(await askBoardRun(2, 'a', vi.fn(() => Promise.reject(new Error('down'))))).toBeNull();
  });
});
