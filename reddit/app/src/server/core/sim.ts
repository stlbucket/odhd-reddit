/**
 * The game's own code, as the server uses it (reddit/docs/plan.md, M4). This is the one place the server reaches out
 * of reddit/app into the repo's src/game/: the same files the web client is built from, never a copy. Everything else
 * in the server imports the game from here. Only the DOM-free part of src/game/ may be named: no view, no ui.
 */
export {
  replayFingerprint,
  replayRun,
  SIM_VERSION,
  type Replay,
  type RunInput,
  type RunLog,
  type RunResult,
} from '../../../../../src/game/runlog';
// The daily course (M1): which day it is and the course every player gets on it.
export { dailyAt, dailyCourse, dayDate, parseDaily, type Daily } from '../../../../../src/game/daily';
// The day's scored run (M5): the limits and the answers the game and the server share.
export {
  MAX_LOG_BYTES,
  MAX_RUN_TICKS,
  MIN_WIN_TICKS,
  type DayRun,
  type RunPlaced,
  type RunVerdict,
} from '../../../../../src/game/day-run';
// The commands a pad can send (the easter eggs' `run_off` is among them: the run check leaves it out).
export { COMMANDS } from '../../../../../src/game/sim/flock';
