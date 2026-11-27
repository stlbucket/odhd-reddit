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
// THROWAWAY (Spike B): what the replay route and the game's sender share. M5 deletes it with the route.
export { judgeRun, type SpikeBody, type SpikeVerdict } from '../../../../../src/game/spike';
