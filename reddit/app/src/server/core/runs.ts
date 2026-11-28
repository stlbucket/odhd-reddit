import { isAllowed } from '../../shared/allow-list';
import { checkRun, type Course } from './run-check';
import { isNewest, markDay, STREAK_POINTS, type StreakStore } from './streak';
import {
  MAX_RUN_TICKS,
  replayRun,
  type DayRun,
  type Replay,
  type RunLog,
  type RunPlaced,
  type RunVerdict,
} from './sim';

/**
 * The day's scored run on the server (reddit/docs/plan.md, M5): one attempt a player a day, its log stored, its
 * claimed score listed on bounds, and a replay of the stored log for the leaders and on request.
 *
 * It imports nothing from Devvit: Redis and the scheduler are handed in (`RunDeps`), so tests/reddit-runs.test.ts,
 * tools/test-replay.mjs and the local preview (vite.config.ts) run the same code against a store in memory. The routes
 * that hand it Reddit's are ../routes/run.ts.
 *
 * One attempt (section 7, layer 4; Q4): `startRun` is the only way to open a scored run, once per player per day. It
 * is spent there, at the player's first input. A run closed mid-way counts as it stands (Q4a): the next time that
 * player's day is asked for (`dayRun`), a run still `started` is listed with what its last checkpoint had.
 * On bounds (layer 3; Q21): `finishRun` checks the log (./run-check.ts) and lists the claimed score, unverified. It
 * replays nothing. A run that lands among the first `LEADERS` asks for a background job, which replays it from its
 * stored log (`verifyRun`); the replay's own score then replaces the claim and the run is verified. A replay that
 * runs out of time leaves the run as it was: listed, unverified (Q17).
 */

/** The only daily game (owner 2026-11-27). */
export const GAME = 'pasture';
/** How many of the day's best runs are replayed (owner 2026-11-27). */
export const LEADERS = 10;
/**
 * The longest a replay may take. Devvit ends a request at 30 s; the replay stops here and the run stays unverified.
 * 26 s (Kevin, 2026-11-25): at the 1.24 ms a tick measured on Reddit's server for 80 sheep it covers `MAX_RUN_TICKS`.
 */
export const REPLAY_BUDGET_MS = 26_000;
/** Run logs and boards are kept this long: 30 days. */
export const RUN_TTL_S = 30 * 86_400;

export const runKey = (day: number, userId: string): string =>
  `day:${day}:${GAME}:run:${userId}`;
export const boardKey = (day: number): string => `day:${day}:${GAME}:board`;
/** A hash, user id to username: who has spent the day's attempt. Its `hSetNX` is what holds a player to one. */
export const playersKey = (day: number): string => `day:${day}:${GAME}:players`;

/** What `day:{N}:pasture:run:{userId}` holds, as JSON. */
export interface StoredRun {
  /** `refused`: the finished log did not pass the check; the attempt is spent and nothing is listed. */
  state: 'started' | 'finished' | 'abandoned' | 'refused';
  userId: string;
  username: string;
  /** Milliseconds, the server's clock. */
  startedAt: number;
  endedAt?: number;
  /** The run's log: the last checkpoint while `started`, the whole run once `finished`. */
  log?: RunLog;
  /** What the board lists: the claim, or the replay's own reading once `verified`. */
  summary?: { score: number; penned: number; ticks: number; won: boolean; bust: boolean };
  /** A replay of `log` ran to its end: `summary` is the replay's. */
  verified: boolean;
  /** The last replay tried. */
  verify?: {
    at: number;
    outcome: 'match' | 'mismatch' | 'out-of-time' | 'unreplayable';
    claimed: number;
    replayed: number | null;
    ticksReplayed: number;
    ms: number;
  };
  /** Why it was refused. */
  refused?: string;
  /**
   * The day was the newest day's post when the run began (M11, ./streak.ts): if it comes to be listed with points,
   * the day counts for the player's streak. Absent or false: an old post's run, which never counts.
   */
  streak?: boolean;
}

/** The part of Redis this needs (Devvit's client has these, with these answers). */
export interface RunStore extends StreakStore {
  get(key: string): Promise<string | undefined | null>;
  set(key: string, value: string): Promise<unknown>;
  expire(key: string, seconds: number): Promise<unknown>;
  hSetNX(key: string, field: string, value: string): Promise<number>;
  hGetAll(key: string): Promise<Record<string, string>>;
  zAdd(key: string, member: { member: string; score: number }): Promise<unknown>;
  zCard(key: string): Promise<number>;
  /** Place from the lowest score, 0 the lowest. */
  zRank(key: string, member: string): Promise<number | undefined | null>;
  zRange(
    key: string,
    start: number,
    stop: number,
    options: { by: 'rank'; reverse: boolean }
  ): Promise<{ member: string; score: number }[]>;
}

export interface RunDeps {
  store: RunStore;
  /** Ask for `verifyRun(day, userId)` to be run soon, outside this request. */
  schedule(day: number, userId: string): Promise<void>;
  /** Milliseconds. */
  now(): number;
}

/** A sorted set's score: the points, and in the fraction the time, so of two runs with the same points the shorter is ahead. */
export const boardScore = (points: number, ticks: number): number =>
  points + (MAX_RUN_TICKS - Math.min(MAX_RUN_TICKS, Math.max(0, ticks))) / (MAX_RUN_TICKS + 1);

async function read(deps: RunDeps, day: number, userId: string): Promise<StoredRun | null> {
  const text = await deps.store.get(runKey(day, userId));
  if (!text) return null;
  try {
    return JSON.parse(text) as StoredRun;
  } catch {
    return null;
  }
}

async function write(deps: RunDeps, day: number, run: StoredRun): Promise<void> {
  const key = runKey(day, run.userId);
  await deps.store.set(key, JSON.stringify(run));
  await deps.store.expire(key, RUN_TTL_S);
}

/** Put `run` on the day's board with its summary, and answer its place: 1 the best. */
async function list(
  deps: RunDeps,
  day: number,
  run: StoredRun
): Promise<{ rank: number; of: number }> {
  const key = boardKey(day);
  const s = run.summary!;
  await deps.store.zAdd(key, { member: run.userId, score: boardScore(s.score, s.ticks) });
  await deps.store.expire(key, RUN_TTL_S);
  const of = await deps.store.zCard(key);
  const fromLowest = (await deps.store.zRank(key, run.userId)) ?? 0;
  return { rank: of - fromLowest, of };
}

/**
 * The streak (M11, ./streak.ts): a run of the newest day's post that is listed with points makes its day count. Asked
 * each time the run is listed, so a replay that takes the points away takes the day away too. It never fails the run.
 */
async function streak(deps: RunDeps, day: number, run: StoredRun): Promise<void> {
  if (!run.streak || !run.summary) return;
  const counts = run.summary.score >= STREAK_POINTS;
  try {
    await markDay(deps.store, run.userId, day, counts);
    console.info(`[streak] day ${day}: ${counts ? 'counts' : 'does not count: a run of no points'}`);
  } catch (error) {
    console.warn(
      `[streak] day ${day}: could not be marked: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

const summaryOf = (log: RunLog): NonNullable<StoredRun['summary']> => ({
  score: log.claimed.score,
  penned: log.claimed.penned,
  ticks: log.ticks,
  won: log.claimed.won,
  bust: log.claimed.bust,
});

/** A run among the leaders that no replay has been tried on is given one. */
async function replayIfLeader(
  deps: RunDeps,
  day: number,
  run: StoredRun,
  rank: number
): Promise<void> {
  if (rank > LEADERS || run.verified || run.verify) return;
  try {
    await deps.schedule(day, run.userId);
    console.info(`[run] day ${day}: place ${rank} is to be replayed`);
  } catch (error) {
    console.warn(
      `[run] day ${day}: the replay of place ${rank} could not be asked for: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

/**
 * A run that was begun and never finished, on a page that is gone: it counts as it stands (Q4a). What its last
 * checkpoint had is listed; with no checkpoint, or one that does not pass the check, the attempt is spent on nothing.
 */
async function settle(deps: RunDeps, day: number, course: Course, run: StoredRun): Promise<StoredRun> {
  const checked = run.log ? checkRun(run.log, course, false) : null;
  run.endedAt = deps.now();
  if (checked?.ok) {
    run.state = 'abandoned';
    run.summary = summaryOf(checked.log);
    await write(deps, day, run);
    const { rank, of } = await list(deps, day, run);
    await streak(deps, day, run);
    console.info(
      `[run] day ${day}: a run closed mid-way counts as it stood: ${run.summary.ticks} ticks, score ${run.summary.score}, place ${rank} of ${of}`
    );
    await replayIfLeader(deps, day, run, rank);
  } else {
    run.state = 'refused';
    run.refused = checked ? checked.reason : 'no-checkpoint';
    delete run.log;
    await write(deps, day, run);
    console.info(
      `[run] day ${day}: a run closed mid-way left nothing to count (${run.refused})`
    );
  }
  return run;
}

/**
 * The player's attempt at the day, as a page that has just loaded is told it. A run still `started` belongs to a page
 * that is gone (this one has only just loaded), so it is settled here. A player who is not logged in has no attempt,
 * and is told so (`logged-out`, plan M14): the page then plays as practice and offers the login.
 */
export async function dayRun(
  deps: RunDeps,
  day: number,
  course: Course,
  userId: string | undefined
): Promise<DayRun> {
  if (!userId) return { state: 'logged-out' };
  let run = await read(deps, day, userId);
  if (!run) return { state: 'unused' };
  if (run.state === 'started') run = await settle(deps, day, course, run);
  return run.summary ? { state: 'spent', score: run.summary.score } : { state: 'spent' };
}

/** Spend the player's one attempt at the day. `scored: false`: it was spent already, and this run is practice. */
export async function startRun(
  deps: RunDeps,
  day: number,
  userId: string,
  username: string
): Promise<{ scored: boolean; reason?: string }> {
  const key = playersKey(day);
  if ((await deps.store.hSetNX(key, userId, username)) !== 1) {
    console.info(`[run] day ${day}: start refused, the attempt is spent`);
    return { scored: false, reason: 'spent' };
  }
  await deps.store.expire(key, RUN_TTL_S);
  await write(deps, day, {
    state: 'started',
    userId,
    username,
    startedAt: deps.now(),
    verified: false,
    streak: await isNewest(deps.store, day),
  });
  console.info(`[run] day ${day}: a scored run begins`);
  return { scored: true };
}

/** Store the run so far. Only a run that is `started` takes one. */
export async function checkpointRun(
  deps: RunDeps,
  day: number,
  course: Course,
  userId: string,
  posted: unknown
): Promise<{ ok: boolean; reason?: string }> {
  const run = await read(deps, day, userId);
  if (run?.state !== 'started') return { ok: false, reason: 'no-open-run' };
  const checked = checkRun(posted, course, false);
  if (!checked.ok) {
    console.info(`[run] day ${day}: checkpoint refused (${checked.reason}): ${checked.message}`);
    return { ok: false, reason: checked.reason };
  }
  // an older checkpoint that arrives late does not replace a newer one
  if (run.log && run.log.ticks > checked.log.ticks) return { ok: true };
  run.log = checked.log;
  await write(deps, day, run);
  return { ok: true };
}

/**
 * The finished run. With no open attempt it is practice and nothing is kept. A log that does not pass the check
 * closes the attempt with nothing listed. Else it is stored and listed with its claimed score, unverified.
 */
export async function finishRun(
  deps: RunDeps,
  day: number,
  course: Course,
  userId: string,
  posted: unknown
): Promise<RunPlaced> {
  const run = await read(deps, day, userId);
  if (run?.state !== 'started') return { scored: false, reason: 'practice' };
  const checked = checkRun(posted, course, true);
  run.endedAt = deps.now();
  if (!checked.ok) {
    run.state = 'refused';
    run.refused = checked.reason;
    delete run.log;
    await write(deps, day, run);
    console.info(`[run] day ${day}: run refused (${checked.reason}): ${checked.message}`);
    return { scored: false, reason: checked.reason };
  }
  run.state = 'finished';
  run.log = checked.log;
  run.summary = summaryOf(checked.log);
  await write(deps, day, run);
  const { rank, of } = await list(deps, day, run);
  await streak(deps, day, run);
  console.info(
    `[run] day ${day}: listed on bounds, unverified: ${run.summary.ticks} ticks, ${checked.log.inputs.length} inputs, score ${run.summary.score}, out ${run.summary.penned}, place ${rank} of ${of}`
  );
  await replayIfLeader(deps, day, run, rank);
  return { scored: true, rank, of };
}

/** Thrown out of the replay when its time is up. */
const OUT_OF_TIME = Symbol('out of time');

/**
 * Replay `log`, giving up once it has taken `budgetMs` (looked at once every 60 ticks). `replay: null`: it gave up
 * after `ticksReplayed` ticks, and nothing is known of the run's result.
 */
export function replayWithin(
  log: RunLog,
  budgetMs: number,
  now: () => number = () => performance.now()
): { replay: Replay | null; ticksReplayed: number; ms: number } {
  const began = now();
  let played = 0;
  let replay: Replay | null = null;
  try {
    replay = replayRun(log, (ticks) => {
      played = ticks;
      if (ticks % 60 === 0 && ticks < log.ticks && now() - began > budgetMs) throw OUT_OF_TIME;
    });
  } catch (error) {
    if (error !== OUT_OF_TIME) throw error;
  }
  return {
    replay,
    ticksReplayed: replay ? (replay.ok ? log.ticks : 0) : played,
    ms: Math.round(now() - began),
  };
}

/**
 * Replay a stored run's log and write what came of it into `run` (not into the store): a replay that ran to its end
 * verifies it, and its own reading is then the run's `summary`. `where` names the run in the log lines: `day 4`.
 * The day's runs and the library's (./library.ts) are replayed alike.
 */
export function replayStored(
  run: StoredRun & { log: RunLog },
  where: string,
  at: number,
  budgetMs = REPLAY_BUDGET_MS,
  now?: () => number
): Pick<NonNullable<StoredRun['verify']>, 'outcome' | 'claimed' | 'replayed' | 'ticksReplayed' | 'ms'> & { message?: string } {
  const log = run.log;
  const claimed = log.claimed.score;
  let r: ReturnType<typeof replayWithin>;
  try {
    r = replayWithin(log, budgetMs, now);
  } catch (error) {
    r = { replay: { ok: false, reason: 'mode', message: `the replay threw: ${error instanceof Error ? error.message : String(error)}` }, ticksReplayed: 0, ms: 0 };
  }
  const rate = `${r.ms} ms, ${(r.ms / Math.max(1, r.ticksReplayed)).toFixed(3)} ms a tick`;
  const what = `${where}: ${log.sheep ?? '?'} sheep, ${log.ticks} ticks, ${log.inputs.length} inputs`;
  let outcome: NonNullable<StoredRun['verify']>['outcome'];
  let replayed: number | null = null;
  let message: string | undefined;
  if (r.replay === null) {
    outcome = 'out-of-time';
    console.warn(
      `[verify] ${what}: RAN OUT OF TIME at tick ${r.ticksReplayed} after ${rate}; the run stays unverified, claimed ${claimed}`
    );
  } else if (!r.replay.ok) {
    outcome = 'unreplayable';
    message = r.replay.message;
    console.warn(`[verify] ${what}: cannot be replayed (${r.replay.reason}): ${r.replay.message}`);
  } else {
    const res = r.replay.result;
    replayed = res.score;
    outcome = r.replay.matches ? 'match' : 'mismatch';
    run.verified = true;
    run.summary = { score: res.score, penned: res.penned, ticks: log.ticks, won: res.won, bust: res.bust };
    console.info(
      `[verify] ${what}: claimed ${claimed}, replayed ${res.score}, ${r.replay.matches ? 'match' : 'MISMATCH'}; ${rate}`
    );
    if (!r.replay.matches) {
      console.info(
        `[verify] results: claimed ${JSON.stringify(log.claimed)}, replayed ${JSON.stringify(res)}; the replay's is the score`
      );
    }
  }
  run.verify = { at, outcome, claimed, replayed, ticksReplayed: r.ticksReplayed, ms: r.ms };
  return { ...run.verify, ...(message ? { message } : {}) };
}

/**
 * Replay a player's stored run of a day and say what came of it. A replay that runs to its end verifies the run: its
 * own reading becomes the run's score on the board, whether or not it is the one claimed. One that runs out of time,
 * or cannot run, changes nothing but the note of having tried. Then the next leader no replay was tried on is asked for.
 */
export async function verifyRun(
  deps: RunDeps,
  day: number,
  userId: string,
  budgetMs = REPLAY_BUDGET_MS,
  now?: () => number
): Promise<RunVerdict> {
  const run = await read(deps, day, userId);
  if (!run?.log || !run.summary || (run.state !== 'finished' && run.state !== 'abandoned')) {
    return { ok: false, reason: 'no-run', message: `no listed run of that player on day ${day}` };
  }
  const log = run.log;
  const v = replayStored(run as StoredRun & { log: RunLog }, `day ${day}`, deps.now(), budgetMs, now);
  await write(deps, day, run);
  if (run.verified) {
    await list(deps, day, run);
    await streak(deps, day, run);
  }
  await replayNextLeader(deps, day);
  return {
    ok: true,
    day,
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

/** Among the day's leaders, the best run no replay has been tried on: ask for its replay. One at a time. */
async function replayNextLeader(deps: RunDeps, day: number): Promise<void> {
  const top = await deps.store.zRange(boardKey(day), 0, LEADERS - 1, { by: 'rank', reverse: true });
  for (let i = 0; i < top.length; i++) {
    const run = await read(deps, day, top[i]!.member);
    if (run && !run.verified && !run.verify) return replayIfLeader(deps, day, run, i + 1);
  }
}

/**
 * `verify a run` (Q21; owner 2026-11-27): a player on the diagnostics allow-list asks for any one run of a day to be
 * replayed, by its player's name; with no name, their own. `allowList` is the subreddit's setting, `asker` who asks.
 */
export async function verifyOnRequest(
  deps: RunDeps,
  allowList: unknown,
  asker: { userId: string | undefined; username: string | undefined },
  day: unknown,
  username: unknown,
  budgetMs = REPLAY_BUDGET_MS
): Promise<RunVerdict> {
  if (!isAllowed(allowList, asker.username)) {
    return { ok: false, reason: 'not-allowed', message: 'only a player on the diagnostics list may ask' };
  }
  if (typeof day !== 'number' || !Number.isInteger(day)) {
    return { ok: false, reason: 'bad-request', message: 'no day was named' };
  }
  const name = typeof username === 'string' ? username.trim().replace(/^\/?u\//i, '').toLowerCase() : '';
  let userId = asker.userId;
  if (name !== '') {
    const players = await deps.store.hGetAll(playersKey(day));
    userId = Object.keys(players).find((id) => players[id]!.toLowerCase() === name);
  }
  if (!userId) {
    return { ok: false, reason: 'no-run', message: `no run of ${name === '' ? 'yours' : 'that player'} on day ${day}` };
  }
  return verifyRun(deps, day, userId, budgetMs);
}

/** A `RunStore` in memory: for the tests and the local preview. Never the server's. */
export function memoryStore(): RunStore & { keys(): string[] } {
  const strings = new Map<string, string>();
  const hashes = new Map<string, Record<string, string>>();
  const sets = new Map<string, Map<string, number>>();
  const bits = new Map<string, Set<number>>();
  const sorted = (key: string) =>
    [...(sets.get(key) ?? new Map<string, number>())]
      .map(([member, score]) => ({ member, score }))
      .sort((a, b) => a.score - b.score || (a.member < b.member ? -1 : 1));
  return {
    keys: () => [...strings.keys(), ...hashes.keys(), ...sets.keys(), ...bits.keys()],
    get: (key) => Promise.resolve(strings.get(key)),
    set: (key, value) => Promise.resolve(void strings.set(key, value)),
    expire: () => Promise.resolve(),
    hSetNX: (key, field, value) => {
      const h = hashes.get(key) ?? {};
      hashes.set(key, h);
      if (Object.hasOwn(h, field)) return Promise.resolve(0);
      h[field] = value;
      return Promise.resolve(1);
    },
    hGet: (key, field) => Promise.resolve(hashes.get(key)?.[field]),
    // BITFIELD, as far as ./streak.ts asks: `set u1 <bit> <0|1>` and `get u32 <bit>`, the first bit the highest
    bitfield: (key, ...cmds) => {
      const b = bits.get(key) ?? new Set<number>();
      bits.set(key, b);
      const out: number[] = [];
      for (let i = 0; i < cmds.length; ) {
        const at = Number(cmds[i + 2]);
        if (cmds[i] === 'set' && cmds[i + 1] === 'u1') {
          out.push(b.has(at) ? 1 : 0);
          if (Number(cmds[i + 3]) === 1) b.add(at);
          else b.delete(at);
          i += 4;
        } else if (cmds[i] === 'get' && cmds[i + 1] === 'u32') {
          let word = 0;
          for (let k = 0; k < 32; k++) word = word * 2 + (b.has(at + k) ? 1 : 0);
          out.push(word);
          i += 3;
        } else throw new Error(`memoryStore: bitfield ${String(cmds[i])} ${String(cmds[i + 1])} is not known`);
      }
      return Promise.resolve(out);
    },
    hGetAll: (key) => Promise.resolve({ ...(hashes.get(key) ?? {}) }),
    zAdd: (key, { member, score }) => {
      const z = sets.get(key) ?? new Map<string, number>();
      sets.set(key, z);
      z.set(member, score);
      return Promise.resolve(1);
    },
    zCard: (key) => Promise.resolve(sets.get(key)?.size ?? 0),
    zRank: (key, member) => {
      const at = sorted(key).findIndex((m) => m.member === member);
      return Promise.resolve(at < 0 ? undefined : at);
    },
    zRange: (key, start, stop, options) => {
      const all = options.reverse ? sorted(key).reverse() : sorted(key);
      return Promise.resolve(all.slice(start, stop < 0 ? undefined : stop + 1));
    },
  };
}
