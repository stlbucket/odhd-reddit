import { beforeAll, describe, expect, it, vi } from 'vitest';
import { dayMetaKey } from '../reddit/app/src/server/core/day';
import { checkpointRun, dayRun, finishRun, memoryStore, runKey, startRun, verifyRun, type RunDeps, type StoredRun } from '../reddit/app/src/server/core/runs';
import { isNewest, markDay, newestDay, streakKey, streakOf } from '../reddit/app/src/server/core/streak';
import { streak as askStreak, STREAK_URL } from '../reddit/app/src/host/streak';
import { dailyCourse } from '../src/game/daily';
import type { RunLog } from '../src/game/runlog';
import { Session } from '../src/game/session';
import { streakSaid } from '../src/ui/played';

/**
 * A player's streak on the server (reddit/docs/plan.md, M11), against a store in memory: reddit/app's core imports
 * nothing from Devvit. The route that hands it Reddit's Redis is thin (reddit/app/src/server/routes/streak.ts).
 */
const USER = 't2_a';

/** A run of a day's course as a player's page records it, ended as it stands; `score` is what it claims. */
function play(day: number, score: number, finish = true): RunLog {
  const { pasture } = dailyCourse(day);
  const s = new Session('pasture', pasture.seed, true, pasture.sheep);
  s.issue('that_ll_do');
  s.issue('away');
  s.runTicks(120);
  if (finish) s.finishRun();
  const log = s.runLog();
  return { ...log, claimed: { ...log.claimed, score } };
}

beforeAll(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

function server() {
  const store = memoryStore();
  let clock = 1_000;
  const deps: RunDeps = { store, schedule: () => Promise.resolve(), now: () => clock++ };
  /** The day's post is made, as M2 does it. */
  const post = (day: number) => store.hSetNX(dayMetaKey(day), 'postId', `t3_${day}`);
  /** The player plays `day`'s run to its end, claiming `score`. */
  const plays = async (day: number, score: number, userId = USER) => {
    await startRun(deps, day, userId, 'a');
    return finishRun(deps, day, dailyCourse(day).pasture, userId, play(day, score));
  };
  const stored = async (day: number) => JSON.parse((await store.get(runKey(day, USER))) ?? 'null') as StoredRun | null;
  return { store, deps, post, plays, stored };
}

describe('the days that count, as bits', () => {
  it('counts days in a row up to the newest, and keeps the best', async () => {
    const store = memoryStore();
    expect(await streakOf(store, USER, 5)).toEqual({ current: 0, best: 0, today: false });
    for (const day of [1, 2, 3, 5, 6]) await markDay(store, USER, day, true);
    expect(await streakOf(store, USER, 3)).toEqual({ current: 3, best: 3, today: true });
    expect(await streakOf(store, USER, 4)).toEqual({ current: 3, best: 3, today: false }); // day 4 still to play: alive
    expect(await streakOf(store, USER, 6)).toEqual({ current: 2, best: 3, today: true }); // day 4 was missed
    expect(await streakOf(store, USER, 7)).toEqual({ current: 2, best: 3, today: false });
    expect(await streakOf(store, USER, 8)).toEqual({ current: 0, best: 3, today: false }); // day 7 was missed too
    expect(await streakOf(store, 't2_b', 6)).toEqual({ current: 0, best: 0, today: false }); // each player their own
    expect(store.keys()).toContain(streakKey(USER));
    expect(streakKey(USER)).toBe('streak:pasture:t2_a');
  });

  it('holds over many days, across the words it is read in', async () => {
    const store = memoryStore();
    for (let day = 20; day <= 70; day++) await markDay(store, USER, day, true);
    await markDay(store, USER, 40, false);
    expect(await streakOf(store, USER, 70)).toEqual({ current: 30, best: 30, today: true });
    expect(await streakOf(store, USER, 39)).toEqual({ current: 20, best: 20, today: true });
    expect(await streakOf(store, USER, 400)).toEqual({ current: 0, best: 30, today: false });
  });

  it('a day can be taken away again, and there is no streak before day 1', async () => {
    const store = memoryStore();
    await markDay(store, USER, 1, true);
    await markDay(store, USER, 2, true);
    await markDay(store, USER, 2, false);
    expect(await streakOf(store, USER, 2)).toEqual({ current: 1, best: 1, today: false });
    expect(await streakOf(store, USER, 0)).toEqual({ current: 0, best: 0, today: false });
  });
});

describe('the newest day', () => {
  it("is the clock's day once its post is made, and the last day with a post until then", async () => {
    const { store, post } = server();
    expect(await newestDay(store, 4)).toBe(3); // no post yet at all
    await post(3);
    expect(await newestDay(store, 4)).toBe(3); // the hours before day 4's post
    expect(await isNewest(store, 3)).toBe(true);
    await post(4);
    expect(await newestDay(store, 4)).toBe(4);
    expect(await isNewest(store, 3)).toBe(false);
    expect(await isNewest(store, 4)).toBe(true);
    expect(await newestDay(store, 6)).toBe(4); // two days with no post made
  });
});

describe('a run and the streak', () => {
  it('a run with points on the newest post counts its day, day after day', async () => {
    const { store, post, plays } = server();
    await post(4);
    expect(await plays(4, 500)).toMatchObject({ scored: true });
    expect(await streakOf(store, USER, 4)).toEqual({ current: 1, best: 1, today: true });
    await post(5);
    expect(await streakOf(store, USER, 5)).toEqual({ current: 1, best: 1, today: false });
    await plays(5, 1);
    expect(await streakOf(store, USER, 5)).toEqual({ current: 2, best: 2, today: true });
  });

  it('a run of no points does not count, and breaks the streak', async () => {
    const { store, post, plays } = server();
    await post(4);
    await plays(4, 500);
    await post(5);
    expect(await plays(5, 0)).toMatchObject({ scored: true }); // M5 lists it; it is on no board, and counts for nothing
    expect(await streakOf(store, USER, 5)).toEqual({ current: 1, best: 1, today: false });
    await post(6);
    expect(await streakOf(store, USER, 6)).toEqual({ current: 0, best: 1, today: false });
    await plays(6, 500);
    expect(await streakOf(store, USER, 6)).toEqual({ current: 1, best: 1, today: true });
  });

  it("an old post's run never counts: a missed day cannot be filled in", async () => {
    const { store, post, plays, stored } = server();
    await post(3);
    await plays(3, 500);
    await post(4);
    await post(5);
    await plays(5, 500);
    await plays(4, 500); // day 4's post, opened on day 5
    expect(await stored(4)).toMatchObject({ state: 'finished', streak: false, summary: { score: 500 } }); // on its own day's board
    expect(await streakOf(store, USER, 5)).toEqual({ current: 1, best: 1, today: true });
  });

  it('a run begun while its post was the newest counts, though the next post is made before it ends', async () => {
    const { store, deps, post } = server();
    await post(4);
    await startRun(deps, 4, USER, 'a');
    await post(5);
    await finishRun(deps, 4, dailyCourse(4).pasture, USER, play(4, 500));
    expect(await streakOf(store, USER, 5)).toEqual({ current: 1, best: 1, today: false });
  });

  it('a run closed mid-way counts as it stood: with points at its last checkpoint, the day counts', async () => {
    const { store, deps, post } = server();
    await post(4);
    const course = dailyCourse(4).pasture;
    await startRun(deps, 4, USER, 'a');
    await checkpointRun(deps, 4, course, USER, play(4, 300, false));
    expect(await streakOf(store, USER, 4)).toMatchObject({ current: 0 }); // not until it is settled
    await dayRun(deps, 4, course, USER); // the player opens the day's post again
    expect(await streakOf(store, USER, 4)).toEqual({ current: 1, best: 1, today: true });

    await startRun(deps, 4, 't2_b', 'b');
    await checkpointRun(deps, 4, course, 't2_b', play(4, 0, false));
    await dayRun(deps, 4, course, 't2_b');
    await startRun(deps, 4, 't2_c', 'c'); // closed with no checkpoint at all
    await dayRun(deps, 4, course, 't2_c');
    expect(await streakOf(store, 't2_b', 4)).toEqual({ current: 0, best: 0, today: false });
    expect(await streakOf(store, 't2_c', 4)).toEqual({ current: 0, best: 0, today: false });
  });

  it("a replay's score is the run's: one that leaves no points takes the day away", async () => {
    const { store, deps, post, plays, stored } = server();
    await post(4);
    await plays(4, 500); // the claim; the run itself, replayed, scores nothing
    expect(await streakOf(store, USER, 4)).toMatchObject({ current: 1, today: true });
    expect(await verifyRun(deps, 4, USER)).toMatchObject({ ok: true, outcome: 'mismatch', verified: true, replayed: 0 });
    expect((await stored(4))?.summary?.score).toBe(0);
    expect(await streakOf(store, USER, 4)).toEqual({ current: 0, best: 0, today: false });
  });

  it('a refused log counts for nothing', async () => {
    const { store, deps, post } = server();
    await post(4);
    await startRun(deps, 4, USER, 'a');
    expect(await finishRun(deps, 4, dailyCourse(4).pasture, USER, { hello: 'sheep' })).toMatchObject({ scored: false });
    expect(await streakOf(store, USER, 4)).toEqual({ current: 0, best: 0, today: false });
  });
});

describe('what the popup says', () => {
  it('is one line: the days in a row and the best', () => {
    expect(streakSaid({ current: 3, best: 7, today: true })).toBe('streak · 3 days · best 7');
    expect(streakSaid({ current: 1, best: 1, today: true })).toBe('streak · 1 day · best 1');
    expect(streakSaid({ current: 0, best: 4, today: false })).toBe('streak · 0 days · best 4');
  });
});

describe("Reddit's host asks for the streak", () => {
  const answering = (body: unknown, ok = true) => vi.fn(() => Promise.resolve({ ok, json: () => Promise.resolve(body) }));

  it('gets it from /api/streak', async () => {
    const fetcher = answering({ streak: { current: 3, best: 7, today: true } });
    expect(await askStreak(fetcher)).toEqual({ current: 3, best: 7, today: true });
    expect(fetcher).toHaveBeenCalledWith(STREAK_URL, { cache: 'no-store' });
    expect(STREAK_URL).toBe('/api/streak');
  });

  it('anything else is no streak, and nothing throws', async () => {
    expect(await askStreak(answering({ streak: null }))).toBeNull(); // not logged in
    expect(await askStreak(answering('ok'))).toBeNull();
    expect(await askStreak(answering({ streak: { current: 3, best: 7, today: true } }, false))).toBeNull();
    expect(await askStreak(answering({ streak: { current: 'three', best: 7 } }))).toBeNull();
    expect(await askStreak(answering({ streak: { current: -1, best: 7 } }))).toBeNull();
    expect(await askStreak(vi.fn(() => Promise.reject(new Error('down'))))).toBeNull();
  });
});
