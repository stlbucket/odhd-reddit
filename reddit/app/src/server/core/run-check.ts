import {
  COMMANDS,
  MAX_RUN_TICKS,
  MIN_WIN_TICKS,
  SIM_VERSION,
  type RunLog,
} from './sim';

/**
 * Is this a run log a board can take: the day's (reddit/docs/plan.md, M5; section 7, layers 1 and 3), or a library
 * game's (M21)? Pure.
 *
 * Shape (layer 1): it is a run log of this sim version, of the Pasture course asked for on the upright field, begun on a
 * new sim, on the game's own params, played by the player; its tick count is whole and under the cap; its inputs are
 * in order, each at a tick of the run and each one the pad can send; its claimed result is a result.
 * Bounds (layer 3; owner 2026-11-27): a won run is at least `MIN_WIN_TICKS` long. There is no ceiling on the score:
 * the leaders are replayed, and that is the guard on it.
 */
export type RunCheck =
  | { ok: true; log: RunLog }
  | { ok: false; reason: RunRefusal; message: string };

export type RunRefusal =
  | 'bad-log'
  | 'version'
  | 'course'
  | 'not-fresh'
  | 'tuned'
  | 'demo'
  | 'too-long'
  | 'inputs'
  | 'not-finished'
  | 'too-fast';

/**
 * A Pasture course: the day's (the game's `Daily['pasture']`), or a library game's (plan M21), which has the game's
 * own flock and so names none, as its run logs name none.
 */
export type Course = { seed: number; sheep?: number };

const BARE = new Set([
  'nip',
  'takeThis',
  'turn',
  'leaveIt',
  'getIn',
  'leaveThese',
  'finish',
]);
/** What a command may carry (the game's `CommandOpts`, without the easter eggs' run-off). */
const OPTS: Record<string, (v: unknown) => boolean> = {
  easy: (v) => typeof v === 'boolean',
  push: (v) => typeof v === 'boolean',
  side: (v) => typeof v === 'number' && Number.isFinite(v),
  pace: (v) => typeof v === 'number' && Number.isFinite(v),
  impulse: (v) => v === 'bark' || v === 'lean',
};

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const whole = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v);

function inputFault(input: unknown, ticks: number, last: number): string | null {
  if (!Array.isArray(input) || input.length < 2 || input.length > 4)
    return 'is not an input';
  const [tick, kind, a, opts] = input as unknown[];
  if (!whole(tick) || tick < 0 || tick > ticks) return 'is not at a tick of the run';
  if (tick < last) return 'is out of order';
  if (kind === 'cmd') {
    if (typeof a !== 'string' || !COMMANDS.has(a) || a === 'run_off')
      return 'is a command no pad sends';
    if (opts === undefined) return null;
    if (!isObject(opts)) return 'has options that are not options';
    for (const [key, value] of Object.entries(opts)) {
      if (!OPTS[key]?.(value)) return `has an option no pad sends (${key})`;
    }
    return null;
  }
  if (kind === 'takeThese')
    return input.length === 3 && (a === 0 || a === 1) ? null : 'is not these or those';
  if (typeof kind === 'string' && BARE.has(kind))
    return input.length === 2 ? null : 'carries more than its kind';
  return 'is of no kind the game records';
}

/**
 * `final`: the log of a finished run (POST /api/run), which must say it finished and pass the time floor. Not final:
 * a checkpoint, the run so far.
 */
export function checkRun(posted: unknown, course: Course, final: boolean): RunCheck {
  const no = (reason: RunRefusal, message: string): RunCheck => ({
    ok: false,
    reason,
    message,
  });
  if (!isObject(posted)) return no('bad-log', 'not a run log');
  const log = posted as unknown as RunLog;
  if (!Array.isArray(log.inputs) || !isObject(log.claimed))
    return no('bad-log', 'not a run log');
  if (log.simVersion !== SIM_VERSION)
    return no(
      'version',
      `recorded on sim version ${String(log.simVersion)}, the server is on ${SIM_VERSION}`
    );
  if (
    log.mode !== 'pasture' ||
    log.seed !== course.seed ||
    log.sheep !== course.sheep ||
    log.upright !== true
  )
    return no('course', 'not the course');
  if (log.fresh !== true) return no('not-fresh', 'the run did not begin on a new sim');
  if (log.tuned !== false) return no('tuned', 'the run was played on params changed by hand');
  if (log.demo !== false) return no('demo', 'the demo handler played some of it');
  if (!whole(log.ticks) || log.ticks < 0) return no('bad-log', 'ticks is not a whole number');
  if (log.ticks > MAX_RUN_TICKS)
    return no('too-long', `${log.ticks} ticks is over the limit of ${MAX_RUN_TICKS}`);
  if (log.inputs.length > MAX_RUN_TICKS) return no('inputs', 'too many inputs');
  let last = 0;
  for (let i = 0; i < log.inputs.length; i++) {
    const fault = inputFault(log.inputs[i], log.ticks, last);
    if (fault) return no('inputs', `input ${i} ${fault}`);
    last = log.inputs[i]![0];
  }
  const c = log.claimed;
  if (
    !whole(c.score) ||
    c.score < 0 ||
    !whole(c.penned) ||
    c.penned < 0 ||
    (course.sheep !== undefined && c.penned > course.sheep) ||
    typeof c.finished !== 'boolean' ||
    typeof c.won !== 'boolean' ||
    typeof c.bust !== 'boolean' ||
    (c.bust && c.score !== 0) ||
    (c.won && (c.bust || !c.finished))
  )
    return no('bad-log', 'the claimed result is not a result');
  if (final && !c.finished) return no('not-finished', 'the run has not finished');
  if (c.won && log.ticks < MIN_WIN_TICKS)
    return no(
      'too-fast',
      `a win in ${log.ticks} ticks is under the floor of ${MIN_WIN_TICKS}`
    );
  return { ok: true, log };
}
