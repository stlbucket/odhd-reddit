import { beforeAll, describe, expect, it, vi } from 'vitest';
import { libraryBoard, libraryEnd, libraryStandings, libraryStart, LIBRARY_BOARD_URL, LIBRARY_URL } from '../reddit/app/src/host/library';
import { libBoard, libBoardKey, libCheckpoint, libFinish, libGames, libPlayersKey, libRunKey, libStandings, libStart, verifyLibRun, type LibDeps, type LibGame, type LibRun } from '../reddit/app/src/server/core/library';
import { memoryStore } from '../reddit/app/src/server/core/runs';
import { dayNumber } from '../src/game/daily';
import { LIBRARY_TOP } from '../src/game/day-run';
import { RECORDINGS } from '../src/game/recordings';
import { SIM_VERSION, type RunLog } from '../src/game/runlog';
import { Session } from '../src/game/session';
import { boardOpen } from '../src/ui/board';
import { cardSaid, isPractice, LIBRARY_SAID } from '../src/ui/library';
import { libraryPlaceSaid } from '../src/ui/result';

/**
 * The library's boards on the server (reddit/docs/plan.md, M21; owner 2026-11-28), against a store in memory:
 * reddit/app's core imports nothing from Devvit. One scored run a day on each game, and the last one stands.
 */
const GAME: LibGame = { id: 'a-game', seed: 4242 };
const OTHER: LibGame = { id: 'another', seed: 777 };
const DAY_MS = 86_400_000;

/** A run of the game's course as a player's page records it: a few commands, then ended as it stands (F). */
function play(seed = GAME.seed, ticks = 240, finish = true): RunLog {
  const s = new Session('pasture', seed, true);
  s.issue('that_ll_do');
  s.issue('away');
  s.runTicks(Math.floor(ticks / 2));
  s.issue('walk_on');
  s.runTicks(ticks - Math.floor(ticks / 2));
  if (finish) s.finishRun();
  return s.runLog();
}
/** The same run claiming these points: nothing is replayed when a run is listed. */
const claiming = (log: RunLog, score: number): RunLog => ({ ...log, claimed: { ...log.claimed, score, bust: false } });
const bust = (log: RunLog): RunLog => ({ ...log, claimed: { ...log.claimed, score: 0, won: false, bust: true } });

let run: RunLog;
let part: RunLog;
beforeAll(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  run = play();
  part = play(GAME.seed, 120, false);
});

function server() {
  const store = memoryStore();
  const asked: [string, string][] = [];
  const clock = { at: Date.UTC(2026, 10, 28, 12) };
  const deps: LibDeps = { store, games: [GAME, OTHER], schedule: (game, userId) => Promise.resolve(void asked.push([game, userId])), now: () => clock.at++ };
  const stored = async (userId: string, g = GAME) => JSON.parse((await store.get(libRunKey(g, userId))) ?? 'null') as LibRun | null;
  const tomorrow = () => (clock.at += DAY_MS);
  /** A player's whole scored run of the day, claiming these points. */
  const scores = async (userId: string, score: number, g = GAME) => {
    expect(await libStart(deps, g.id, userId, userId.slice(3))).toEqual({ scored: true });
    return libFinish(deps, g.id, userId, claiming(run, score));
  };
  return { store, deps, asked, clock, stored, tomorrow, scores };
}

describe('the games that have a board', () => {
  it('are the recorded games Reddit plays: Pasture, upright, of this sim version, each by its id and course', () => {
    const made = (id: string, over: Partial<RunLog>) => ({ id, log: { simVersion: SIM_VERSION, mode: 'pasture', seed: 1, upright: true, ...over } as RunLog });
    expect(libGames([made('a', { seed: 5 }), made('wide', { upright: false }), made('trial', { mode: 'competition' }), made('old', { simVersion: SIM_VERSION - 1 }), made('flock', { seed: 6, sheep: 40 })])).toEqual([
      { id: 'a', seed: 5 },
      { id: 'flock', seed: 6, sheep: 40 },
    ]);
  });

  it('every recorded game shipped for the upright page has one, on a key of its own', () => {
    const games = libGames(RECORDINGS);
    expect(games.map((g) => g.id)).toEqual(RECORDINGS.filter((r) => r.log.mode === 'pasture' && r.log.upright).map((r) => r.id));
    expect(games.length).toBeGreaterThan(0);
    expect(new Set(games.map(libBoardKey)).size).toBe(games.length);
    expect(libBoardKey(GAME)).toBe(`lib:v${SIM_VERSION}:pasture:4242:board`); // the sim's version is in it: a bump starts every board empty
  });
});

describe('one scored run a day on each game', () => {
  it('the first start of a day is the scored run, a second is practice, and the next day has one again', async () => {
    const { deps, tomorrow, store, clock } = server();
    expect(await libStart(deps, GAME.id, 't2_a', 'a')).toEqual({ scored: true });
    expect(await libStart(deps, GAME.id, 't2_a', 'a')).toEqual({ scored: false, reason: 'spent' });
    expect(await libStart(deps, OTHER.id, 't2_a', 'a')).toEqual({ scored: true }); // each game has its own
    expect(await libStart(deps, GAME.id, 't2_b', 'b')).toEqual({ scored: true }); // and each player
    expect(await store.hGetAll(libPlayersKey(GAME, dayNumber(new Date(clock.at))))).toEqual({ t2_a: 'a', t2_b: 'b' });
    tomorrow();
    expect(await libStart(deps, GAME.id, 't2_a', 'a')).toEqual({ scored: true });
  });

  it('a game that is not in the library has no run', async () => {
    const { deps } = server();
    expect(await libStart(deps, 'nope', 't2_a', 'a')).toEqual({ scored: false, reason: 'no-game' });
    expect(await libFinish(deps, 'nope', 't2_a', run)).toEqual({ scored: false, reason: 'no-game' });
    expect(await libCheckpoint(deps, undefined, 't2_a', part)).toEqual({ ok: false, reason: 'no-game' });
    expect(await libBoard(deps, 'nope', 't2_a')).toBeNull();
  });

  it('a finished run with no start is practice, and one of another course is refused and listed nowhere', async () => {
    const { deps, stored } = server();
    expect(await libFinish(deps, GAME.id, 't2_a', run)).toEqual({ scored: false, reason: 'practice' });
    await libStart(deps, GAME.id, 't2_a', 'a');
    expect(await libFinish(deps, GAME.id, 't2_a', play(OTHER.seed))).toEqual({ scored: false, reason: 'course' });
    expect((await stored('t2_a'))?.state).toBe('refused');
    expect((await libBoard(deps, GAME.id, 't2_a'))?.of).toBe(0);
  });
});

describe('the last run stands', () => {
  it('a finished run is listed with its place, among the runs with points', async () => {
    const { scores, deps } = server();
    expect(await scores('t2_a', 500)).toEqual({ scored: true, rank: 1, of: 1 });
    expect(await scores('t2_b', 900)).toEqual({ scored: true, rank: 1, of: 2 });
    expect(await scores('t2_c', 700)).toEqual({ scored: true, rank: 2, of: 3 });
    const b = await libBoard(deps, GAME.id, 't2_a');
    expect(b?.game).toBe(GAME.id);
    expect(b?.top.map((r) => [r.rank, r.username, r.score, r.you])).toEqual([[1, 'b', 900, false], [2, 'c', 700, false], [3, 'a', 500, true]]);
    expect(b?.you?.rank).toBe(3);
    expect((await libBoard(deps, OTHER.id, 't2_a'))?.of).toBe(0); // a board a game
  });

  it("the next day's run replaces it, though it is the lower: a player who tries to climb can drop", async () => {
    const { scores, deps, tomorrow } = server();
    await scores('t2_a', 900);
    await scores('t2_b', 700);
    tomorrow();
    expect(await scores('t2_a', 300)).toEqual({ scored: true, rank: 2, of: 2 });
    expect((await libBoard(deps, GAME.id, 't2_a'))?.top.map((r) => [r.username, r.score])).toEqual([['b', 700], ['a', 300]]);
    tomorrow();
    expect(await scores('t2_a', 800)).toEqual({ scored: true, rank: 1, of: 2 });
  });

  it('from the start of a run the one before it is gone: the player has no place until the new one is listed', async () => {
    const { scores, deps, tomorrow } = server();
    await scores('t2_a', 900);
    await scores('t2_b', 700);
    tomorrow();
    await libStart(deps, GAME.id, 't2_a', 'a');
    const b = await libBoard(deps, GAME.id, 't2_a');
    expect(b?.of).toBe(1);
    expect(b?.you).toBeNull();
    expect((await libStandings(deps, 't2_a', false)).games[GAME.id]).toMatchObject({ today: true, score: null, rank: null, of: 1 });
  });

  it('a bust takes the place away (owner 2026-11-28): it is scored, with no place', async () => {
    const { scores, deps, tomorrow } = server();
    await scores('t2_a', 900);
    tomorrow();
    await libStart(deps, GAME.id, 't2_a', 'a');
    expect(await libFinish(deps, GAME.id, 't2_a', bust(run))).toEqual({ scored: true, of: 0 });
    expect((await libBoard(deps, GAME.id, 't2_a'))?.you).toBeNull();
  });

  it('a run closed mid-way counts as it stood at its last checkpoint, once a page that has just loaded asks', async () => {
    const { scores, deps, tomorrow, stored } = server();
    await scores('t2_a', 900);
    tomorrow();
    await libStart(deps, GAME.id, 't2_a', 'a');
    expect(await libCheckpoint(deps, GAME.id, 't2_a', claiming(part, 120))).toEqual({ ok: true });
    // a page with the run under way may ask (the library's popup, opened mid-run): nothing is settled
    expect((await libStandings(deps, 't2_a', false)).games[GAME.id]).toMatchObject({ today: true, score: null, rank: null, of: 0 });
    expect((await stored('t2_a'))?.state).toBe('started');
    expect((await libStandings(deps, 't2_a', true)).games[GAME.id]).toMatchObject({ today: true, score: 120, rank: 1, of: 1 });
    expect((await stored('t2_a'))?.state).toBe('abandoned');
    expect(await libFinish(deps, GAME.id, 't2_a', run)).toEqual({ scored: false, reason: 'practice' }); // it is closed
  });

  it('a run closed before any checkpoint leaves nothing: the place is gone', async () => {
    const { scores, deps, tomorrow, stored } = server();
    await scores('t2_a', 900);
    tomorrow();
    await libStart(deps, GAME.id, 't2_a', 'a');
    expect((await libStandings(deps, 't2_a', true)).games[GAME.id]).toMatchObject({ today: true, score: null, rank: null, of: 0 });
    expect((await stored('t2_a'))?.refused).toBe('no-checkpoint');
  });
});

describe('the standings', () => {
  it('say of every game whether today is spent, and the place and points that stand', async () => {
    const { scores, deps, tomorrow } = server();
    await scores('t2_a', 500);
    await scores('t2_b', 900);
    expect(await libStandings(deps, 't2_a', true)).toMatchObject({ loggedOut: false, games: { [GAME.id]: { today: true, score: 500, rank: 2, of: 2 }, [OTHER.id]: { today: false, score: null, rank: null, of: 0 } } });
    tomorrow();
    expect((await libStandings(deps, 't2_a', true)).games[GAME.id]).toMatchObject({ today: false, score: 500, rank: 2, of: 2 }); // it stands, and today is free
  });

  it("carry the board's best row and the asker's own, for the game's card", async () => {
    const { scores, deps } = server();
    await scores('t2_a', 500);
    await scores('t2_b', 900);
    const mine = (await libStandings(deps, 't2_a', false)).games;
    expect(mine[GAME.id]?.leader).toMatchObject({ rank: 1, score: 900, you: false });
    expect(mine[GAME.id]?.you).toMatchObject({ rank: 2, score: 500, you: true });
    expect(mine[OTHER.id]).toMatchObject({ leader: null, you: null });
    const leaders = (await libStandings(deps, 't2_b', false)).games[GAME.id];
    expect(leaders?.leader).toEqual(leaders?.you); // the leader is the asker: one row
    const out = (await libStandings(deps, undefined, false)).games[GAME.id];
    expect(out?.leader).toMatchObject({ rank: 1, score: 900, you: false });
    expect(out?.you).toBeNull();
  });

  it('a visitor who is not logged in has none, only how many are on each board', async () => {
    const { scores, deps } = server();
    await scores('t2_a', 500);
    expect(await libStandings(deps, undefined, true)).toMatchObject({ loggedOut: true, games: { [GAME.id]: { today: false, score: null, rank: null, of: 1 }, [OTHER.id]: { today: false, score: null, rank: null, of: 0 } } });
    expect((await libBoard(deps, GAME.id, undefined))?.you).toBeNull();
  });
});

describe('the leaders are replayed', () => {
  it("a listed run among the leaders asks for its replay, and the replay's own score replaces an invented one", async () => {
    const { scores, deps, asked, stored } = server();
    await scores('t2_a', 123_456);
    expect(asked).toEqual([[GAME.id, 't2_a']]);
    const v = await verifyLibRun(deps, GAME.id, 't2_a');
    expect(v).toMatchObject({ ok: true, outcome: 'mismatch', verified: true, claimed: 123_456, replayed: run.claimed.score });
    expect((await stored('t2_a'))?.summary?.score).toBe(run.claimed.score);
    const b = await libBoard(deps, GAME.id, 't2_a');
    expect(run.claimed.score > 0 ? b?.you?.score : b?.you).toBe(run.claimed.score > 0 ? run.claimed.score : null);
  });

  it('a run of no points is on no board and is not replayed; nor is a run that is not there', async () => {
    const { deps, asked } = server();
    await libStart(deps, GAME.id, 't2_a', 'a');
    await libFinish(deps, GAME.id, 't2_a', bust(run));
    expect(asked).toEqual([]);
    expect(await verifyLibRun(deps, GAME.id, 't2_nobody')).toMatchObject({ ok: false, reason: 'no-run' });
    expect(await verifyLibRun(deps, 'nope', 't2_a')).toMatchObject({ ok: false, reason: 'no-run' });
  });
});

describe("Reddit's host functions for the library", () => {
  const answers = (body: unknown, ok = true) => vi.fn((_url: string) => Promise.resolve({ ok, json: () => Promise.resolve(body) }));

  it('the standings: asked fresh once, and anything but well-formed standings is none', async () => {
    const top = { rank: 1, username: 'a', title: 'Shepherd', score: 5, ticks: 3, verified: false, you: true };
    const good = { standings: { loggedOut: false, games: { a: { today: true, score: 5, rank: 1, of: 3, leader: top, you: 'nobody' }, b: { today: 'yes' } } } };
    const f = answers(good);
    expect(await libraryStandings(true, f)).toEqual({ loggedOut: false, games: { a: { today: true, score: 5, rank: 1, of: 3, leader: top, you: null } } });
    expect(f.mock.calls[0]?.[0]).toBe(`${LIBRARY_URL}?fresh=1`);
    await libraryStandings(false, f);
    expect(f.mock.calls[1]?.[0]).toBe(LIBRARY_URL);
    expect(await libraryStandings(false, answers({ standings: null }))).toBeNull();
    expect(await libraryStandings(false, answers(good, false))).toBeNull();
    expect(await libraryStandings(false, () => Promise.reject(new Error('offline')))).toBeNull();
  });

  it('a board is the board of the game asked for, or none', async () => {
    const row = { rank: 1, username: 'a', title: 'Shepherd', score: 9, ticks: 3, verified: true, you: true };
    const f = answers({ board: { game: 'a b', of: 1, top: [row], you: row } });
    expect(await libraryBoard('a b', LIBRARY_TOP, f)).toEqual({ game: 'a b', of: 1, top: [row], you: row });
    expect(f.mock.calls[0]?.[0]).toBe(`${LIBRARY_BOARD_URL}?game=a%20b&top=${LIBRARY_TOP}`);
    expect(await libraryBoard('other', undefined, f)).toBeNull();
  });

  it('a start is scored only on a plain yes, and a finished run answers its place', async () => {
    expect(await libraryStart('a', answers({ scored: true }))).toBe(true);
    expect(await libraryStart('a', answers({ scored: false, reason: 'spent' }))).toBe(false);
    expect(await libraryStart('a', () => Promise.reject(new Error('offline')))).toBe(false);
    expect(await libraryEnd('a', run, answers({ scored: true, rank: 2, of: 5 }))).toEqual({ scored: true, rank: 2, of: 5 });
    expect(await libraryEnd('a', run, answers('nope'))).toBeNull();
  });
});

describe('what the page says of the boards', () => {
  it("a game's card: how many are on its board, the leader's row and the player's own", () => {
    const row = { rank: 1, username: 'shep', title: 'Trial Champion', score: 1_234_567, ticks: 900, verified: true, you: false };
    const me = { ...row, rank: 3, username: 'me', title: 'Drover', score: 500, verified: false, you: true };
    const said = cardSaid({ today: true, score: 500, rank: 3, of: 41, leader: row, you: me }, false);
    expect(said.count).toBe('41 on the board');
    expect(said.lines).toEqual([
      { place: '1', name: 'shep', title: 'Trial Champion', points: '1,234,567', tick: '✓', you: false, below: false },
      { place: '3', name: 'me', title: 'Drover', points: '500', tick: '', you: true, below: false },
    ]);
    expect(said.note).toBe('');
    // the leader is the player: one row
    expect(cardSaid({ today: true, score: 500, rank: 1, of: 1, leader: { ...me, rank: 1 }, you: { ...me, rank: 1 } }, false).lines).toHaveLength(1);
    // no row of the player's: a line says so, but not to a visitor who is not logged in, nor on an empty board
    expect(cardSaid({ today: false, score: null, rank: null, of: 41, leader: row, you: null }, false).note).toBe(LIBRARY_SAID.notOn);
    expect(cardSaid({ today: false, score: null, rank: null, of: 41, leader: row, you: null }, true).note).toBe('');
    expect(cardSaid({ today: false, score: null, rank: null, of: 0, leader: null, you: null }, false)).toEqual({ count: 'no runs yet', lines: [], note: '' });
  });

  it('`play` is practice once today is spent on that game, and for a visitor who is not logged in', () => {
    const games = { a: { today: true, score: null, rank: null, of: 0, leader: null, you: null }, b: { today: false, score: null, rank: null, of: 0, leader: null, you: null } };
    expect(isPractice({ loggedOut: false, games }, 'a')).toBe(true);
    expect(isPractice({ loggedOut: false, games }, 'b')).toBe(false);
    expect(isPractice({ loggedOut: true, games }, 'b')).toBe(true);
    expect(isPractice(null, 'a')).toBe(false); // no boards (the website): play is play
  });

  it('the end overlay: the place of a scored run, and nothing for practice', () => {
    expect(libraryPlaceSaid({ scored: true, rank: 3, of: 41 })).toBe('all time · 3 of 41');
    expect(libraryPlaceSaid({ scored: true, of: 41 })).toBe('all time · no points, so no place');
    expect(libraryPlaceSaid({ scored: false, reason: 'practice' })).toBe('');
    expect(libraryPlaceSaid(null)).toBe('');
  });

  it('the open places of a board that is not a day\'s leave the day out', () => {
    expect(boardOpen([], LIBRARY_TOP, false)).toBe('All 10 places are open.');
  });
});
