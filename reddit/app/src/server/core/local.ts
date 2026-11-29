/**
 * The server's rules that run with no Reddit behind them, as one entry: what the local preview bundles
 * (vite.config.ts `previewRuns`). The day's scored run (M5) and the day's board (M6) and the streak (M11), over a store in memory; and the
 * settings kept for a player (M15), over one of their own; and the join (M13), over its own too.
 */
export * from './runs';
export { boardOf, dayBoardRun, titlesOf, topAsked } from './board';
export { newestDay, streakOf } from './streak';
export { dayMetaKey } from './day';
export { memorySettings, savedOf, saveSettings } from './settings';
export { join, mayJoin, memoryJoin } from './join';
// the library's boards (M21), over the runs' store
export { libBoard, libBoardKey, libBoardRun, libCheckpoint, libFinish, libRunKey, libStandings, libStart, verifyLibRun } from './library';
export { LIB_GAMES } from './library-games';
