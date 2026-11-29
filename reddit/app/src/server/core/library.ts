import { boardRead, boardRunAt } from './board';
import { checkRun } from './run-check';
import { boardScore, LEADERS, REPLAY_BUDGET_MS, replayStored, type RunStore, type StoredRun } from './runs';
import {
  courseTitles,
  dayNumber,
  LIBRARY_TOP,
  SIM_VERSION,
  type LibraryBoard,
  type LibraryStanding,
  type LibraryStandings,
  type RunLog,
  type RunPlaced,
  type RunVerdict,
} from './sim';

/**
 * The library's boards (reddit/docs/plan.md, M21; owner 2026-11-28): every recorded game of the library has a board
 * of its own, on its course. A player has one scored run a day on each (the server's UTC day), and only the last one
 * is kept: its score stands on the board, whether or not it is the better, so a player who tries to climb can drop.
 *
 * It imports nothing from Devvit: Redis and the scheduler are handed in (`LibDeps`), so tests/reddit-library.test.ts
 * and the local preview run the same code against a store in memory. The routes are ../routes/library.ts.
 *
 * One record a player a game, `lib:v{sim}:pasture:{seed}:run:{userId}`: the last scored run, whole. `libStart` is the
 * only way to open one, once a day (`…:day:{day}:players`, as ./runs.ts holds the day's), at the player's first
 * input, and from there the run before it is gone: the player is off the board (listed with no points, which no board
 * shows) until the new run is listed. A bust is listed with no points too, so it takes the place away (owner
 * 2026-11-28). A run closed mid-way counts as it stood at its last checkpoint, settled the next time a page that has
 * just loaded asks for the player's standings (`settle`), or when the player's next run begins.
 * The run is checked and listed on bounds as the day's is, and the leaders are replayed (./runs.ts `replayStored`).
 *
 * Nothing here expires: a board stands for as long as the sim's version does. The version is part of every key, so a
 * bump of `SIM_VERSION`, which deletes the recorded games, starts every board empty.
 */

/** A library game with a board: a recorded game's id and its course, Pasture on the upright field. */
export interface LibGame {
  id: string;
  seed: number;
  /** The flock, when the recorded game names one; the game's own otherwise. */
  sheep?: number;
}

/**
 * The recorded games that have a board, of those shipped with the game: Pasture on the upright field, of this sim
 * version, the only ones Reddit's page plays.
 */
export function libGames(recordings: readonly { id: string; log: Pick<RunLog, 'simVersion' | 'mode' | 'seed' | 'upright' | 'sheep'> }[]): LibGame[] {
  return recordings
    .filter((r) => r.log.simVersion === SIM_VERSION && r.log.mode === 'pasture' && r.log.upright === true)
    .map((r) => ({ id: r.id, seed: r.log.seed, ...(r.log.sheep === undefined ? {} : { sheep: r.log.sheep }) }));
}

const base = (g: LibGame): string => `lib:v${SIM_VERSION}:pasture:${g.seed}${g.sheep === undefined ? '' : `:${g.sheep}`}`;
export const libRunKey = (g: LibGame, userId: string): string => `${base(g)}:run:${userId}`;
export const libBoardKey = (g: LibGame): string => `${base(g)}:board`;
/** A hash, user id to username: who has spent the day's run on this game. Its `hSetNX` is what holds a player to one. */
export const libPlayersKey = (g: LibGame, day: number): string => `${base(g)}:day:${day}:players`;
/** The day's list of players is kept two days: it is asked only on its own day. */
const PLAYERS_TTL_S = 2 * 86_400;

/** What a player's record holds: a stored run and the UTC day it was begun on. */
export type LibRun = StoredRun & { day: number };

export interface LibDeps {
  store: RunStore;
  /** The games that have a board (`libGames`). */
  games: readonly LibGame[];
  /** Ask for `verifyLibRun(game, userId)` to be run soon, outside this request. */
  schedule(game: string, userId: string): Promise<void>;
  /** Milliseconds. */
  now(): number;
}

const today = (deps: LibDeps): number => dayNumber(new Date(deps.now()));
const gameOf = (deps: LibDeps, id: unknown): LibGame | undefined => deps.games.find((g) => g.id === id);

async function read(deps: LibDeps, g: LibGame, userId: string): Promise<LibRun | null> {
  const text = await deps.store.get(libRunKey(g, userId));
  if (!text) return null;
  try {
    return JSON.parse(text) as LibRun;
  } catch {
    return null;
  }
}

const write = (deps: LibDeps, g: LibGame, run: LibRun): Promise<unknown> => deps.store.set(libRunKey(g, run.userId), JSON.stringify(run));

/** Put the player on the board with these points: none takes their place away (no board shows a run of no points). */
const list = (deps: LibDeps, g: LibGame, userId: string, points: number, ticks: number): Promise<unknown> =>
  deps.store.zAdd(libBoardKey(g), { member: userId, score: boardScore(points, ticks) });

const titles = new Map<string, (score: number) => string>();
/** The titles of a library game's course, as the page names them: the course is laid once, and kept. */
function titlesOf(g: LibGame): (score: number) => string {
  let t = titles.get(base(g));
  if (!t) {
    t = courseTitles('pasture', g.seed, true, g.sheep);
    titles.set(base(g), t);
  }
  return t;
}

/** The player's place on a game's board, and how many are on it. */
const placeOf = (deps: LibDeps, g: LibGame, userId: string | undefined) =>
  boardRead(deps.store, libBoardKey(g), (member) => libRunKey(g, member), userId, titlesOf(g), 0);

/** The same, with the board's best run: what a game's card in the library shows. */
const leaderOf = (deps: LibDeps, g: LibGame, userId: string | undefined) =>
  boardRead(deps.store, libBoardKey(g), (member) => libRunKey(g, member), userId, titlesOf(g), 1);

const summaryOf = (log: RunLog): NonNullable<StoredRun['summary']> => ({
  score: log.claimed.score,
  penned: log.claimed.penned,
  ticks: log.ticks,
  won: log.claimed.won,
  bust: log.claimed.bust,
});

/** A run among the leaders that no replay has been tried on is given one. */
async function replayIfLeader(deps: LibDeps, g: LibGame, run: LibRun, rank: number | null): Promise<void> {
  if (rank === null || rank > LEADERS || run.verified || run.verify) return;
  try {
    await deps.schedule(g.id, run.userId);
    console.info(`[library] ${g.id}: place ${rank} is to be replayed`);
  } catch (error) {
    console.warn(
      `[library] ${g.id}: the replay of place ${rank} could not be asked for: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

/** List a run that has its summary, and answer its place: null for a run of no points. */
async function place(deps: LibDeps, g: LibGame, run: LibRun): Promise<{ rank: number | null; of: number }> {
  const s = run.summary!;
  await list(deps, g, run.userId, s.score, s.ticks);
  const b = await placeOf(deps, g, run.userId);
  return { rank: b.you ? b.you.rank : null, of: b.of };
}

/**
 * A run that was begun and never finished, on a page that is gone: it counts as it stood at its last checkpoint. With
 * no checkpoint, or one that does not pass the check, the day's run is spent on nothing and the player has no place.
 */
async function settle(deps: LibDeps, g: LibGame, run: LibRun): Promise<LibRun> {
  const checked = run.log ? checkRun(run.log, g, false) : null;
  run.endedAt = deps.now();
  if (checked?.ok) {
    run.state = 'abandoned';
    run.summary = summaryOf(checked.log);
    await write(deps, g, run);
    const { rank, of } = await place(deps, g, run);
    console.info(
      `[library] ${g.id}: a run closed mid-way counts as it stood: ${run.summary.ticks} ticks, score ${run.summary.score}, ${rank === null ? 'no place' : `place ${rank} of ${of}`}`
    );
    await replayIfLeader(deps, g, run, rank);
  } else {
    run.state = 'refused';
    run.refused = checked ? checked.reason : 'no-checkpoint';
    delete run.log;
    await write(deps, g, run);
    console.info(`[library] ${g.id}: a run closed mid-way left nothing to count (${run.refused})`);
  }
  return run;
}

/**
 * The player's standing on every game's board. `fresh`: the page that asks has only just loaded, so a run of theirs
 * still `started` belongs to a page that is gone, and is settled here. A page asks so once, and never again while it
 * is up: a later ask may come while a run of its own is under way. A visitor who is not logged in has no standing.
 */
export async function libStandings(deps: LibDeps, userId: string | undefined, fresh: boolean): Promise<LibraryStandings> {
  const day = today(deps);
  const games: Record<string, LibraryStanding> = {};
  await Promise.all(
    deps.games.map(async (g) => {
      if (!userId) {
        const b = await leaderOf(deps, g, undefined);
        games[g.id] = { today: false, score: null, rank: null, of: b.of, leader: b.top[0] ?? null, you: null };
        return;
      }
      let run = await read(deps, g, userId);
      if (run?.state === 'started' && fresh) run = await settle(deps, g, run);
      const b = await leaderOf(deps, g, userId);
      games[g.id] = { today: run?.day === day, score: b.you ? b.you.score : null, rank: b.you ? b.you.rank : null, of: b.of, leader: b.top[0] ?? null, you: b.you };
    })
  );
  return { loggedOut: !userId, games };
}

/** One game's board: its best `top` runs and the asker's own row. null: no such game. */
/** The log of the run at place `rank` of a game's board, to be watched (plan S2; ./board.ts `boardRunAt`), or null. */
export async function libBoardRun(deps: LibDeps, id: unknown, rank: unknown, username: unknown): Promise<RunLog | null> {
  const g = gameOf(deps, id);
  return g ? boardRunAt(deps.store, libBoardKey(g), (member) => libRunKey(g, member), rank, username) : null;
}

export async function libBoard(deps: LibDeps, id: unknown, userId: string | undefined, top = LIBRARY_TOP): Promise<LibraryBoard | null> {
  const g = gameOf(deps, id);
  if (!g) return null;
  return { game: g.id, ...(await boardRead(deps.store, libBoardKey(g), (member) => libRunKey(g, member), userId, titlesOf(g), top)) };
}

/**
 * Spend the player's one scored run of the day on a game. `scored: false`: it was spent already, and this run is
 * practice. From here the run before it is gone, and the player is off the board until this one is listed.
 */
export async function libStart(deps: LibDeps, id: unknown, userId: string, username: string): Promise<{ scored: boolean; reason?: string }> {
  const g = gameOf(deps, id);
  if (!g) return { scored: false, reason: 'no-game' };
  const day = today(deps);
  const key = libPlayersKey(g, day);
  if ((await deps.store.hSetNX(key, userId, username)) !== 1) {
    console.info(`[library] ${g.id}: start refused, today's run is spent`);
    return { scored: false, reason: 'spent' };
  }
  await deps.store.expire(key, PLAYERS_TTL_S);
  await write(deps, g, { state: 'started', day, userId, username, startedAt: deps.now(), verified: false });
  await list(deps, g, userId, 0, 0);
  console.info(`[library] ${g.id}: a scored run begins`);
  return { scored: true };
}

/** Store the run so far. Only a run that is `started` takes one. */
export async function libCheckpoint(deps: LibDeps, id: unknown, userId: string, posted: unknown): Promise<{ ok: boolean; reason?: string }> {
  const g = gameOf(deps, id);
  if (!g) return { ok: false, reason: 'no-game' };
  const run = await read(deps, g, userId);
  if (run?.state !== 'started') return { ok: false, reason: 'no-open-run' };
  const checked = checkRun(posted, g, false);
  if (!checked.ok) {
    console.info(`[library] ${g.id}: checkpoint refused (${checked.reason}): ${checked.message}`);
    return { ok: false, reason: checked.reason };
  }
  // an older checkpoint that arrives late does not replace a newer one
  if (run.log && run.log.ticks > checked.log.ticks) return { ok: true };
  run.log = checked.log;
  await write(deps, g, run);
  return { ok: true };
}

/**
 * The finished run. With no open run it is practice and nothing is kept. A log that does not pass the check closes
 * the run with nothing listed. Else it is stored and listed with its claimed score, unverified: `rank` and `of` are
 * its place, and a run of no points is `scored` with no place.
 */
export async function libFinish(deps: LibDeps, id: unknown, userId: string, posted: unknown): Promise<RunPlaced> {
  const g = gameOf(deps, id);
  if (!g) return { scored: false, reason: 'no-game' };
  const run = await read(deps, g, userId);
  if (run?.state !== 'started') return { scored: false, reason: 'practice' };
  const checked = checkRun(posted, g, true);
  run.endedAt = deps.now();
  if (!checked.ok) {
    run.state = 'refused';
    run.refused = checked.reason;
    delete run.log;
    await write(deps, g, run);
    console.info(`[library] ${g.id}: run refused (${checked.reason}): ${checked.message}`);
    return { scored: false, reason: checked.reason };
  }
  run.state = 'finished';
  run.log = checked.log;
  run.summary = summaryOf(checked.log);
  await write(deps, g, run);
  const { rank, of } = await place(deps, g, run);
  console.info(
    `[library] ${g.id}: listed on bounds, unverified: ${run.summary.ticks} ticks, ${checked.log.inputs.length} inputs, score ${run.summary.score}, ${rank === null ? 'no place' : `place ${rank} of ${of}`}`
  );
  await replayIfLeader(deps, g, run, rank);
  return rank === null ? { scored: true, of } : { scored: true, rank, of };
}

/**
 * Replay a player's stored run on a library game, as the day's leaders are replayed (./runs.ts `verifyRun`): a replay
 * that runs to its end verifies the run, and its own reading becomes the run's score on the board. Then the next
 * leader no replay was tried on is asked for.
 */
export async function verifyLibRun(deps: LibDeps, id: unknown, userId: string, budgetMs = REPLAY_BUDGET_MS, now?: () => number): Promise<RunVerdict> {
  const g = gameOf(deps, id);
  const run = g ? await read(deps, g, userId) : null;
  if (!g || !run?.log || !run.summary || (run.state !== 'finished' && run.state !== 'abandoned')) {
    return { ok: false, reason: 'no-run', message: `no listed run of that player on library game ${String(id)}` };
  }
  const log = run.log;
  const v = replayStored(run as LibRun & { log: RunLog }, `library ${g.id}`, deps.now(), budgetMs, now);
  await write(deps, g, run);
  if (run.verified) await list(deps, g, run.userId, run.summary.score, run.summary.ticks);
  const top = await deps.store.zRange(libBoardKey(g), 0, LEADERS - 1, { by: 'rank', reverse: true });
  for (let i = 0; i < top.length; i++) {
    if (top[i]!.score < 1) break; // runs of no points: on no board
    const next = await read(deps, g, top[i]!.member);
    if (next && !next.verified && !next.verify && (next.state === 'finished' || next.state === 'abandoned')) {
      await replayIfLeader(deps, g, next, i + 1);
      break;
    }
  }
  return {
    ok: true,
    day: run.day,
    username: run.username,
    state: run.state,
    outcome: v.outcome,
    verified: run.verified,
    claimed: v.claimed,
    replayed: v.replayed,
    ticks: log.ticks,
    ticksReplayed: v.ticksReplayed,
    ms: v.ms,
    ...(v.message ? { message: v.message } : {}),
  };
}
