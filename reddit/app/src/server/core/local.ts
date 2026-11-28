/**
 * The server's rules that run with no Reddit behind them, as one entry: what the local preview bundles
 * (vite.config.ts `previewRuns`). The day's scored run (M5) and the day's board (M6) and the streak (M11), over a store in memory.
 */
export * from './runs';
export { boardOf, titlesOf } from './board';
export { newestDay, streakOf } from './streak';
export { dayMetaKey } from './day';
