import type { HostOverride } from '../../../../src/ui/host';
import { daily } from './daily';
import { mayDiagnose } from './diagnostics';
import { spikeRunEnded } from './spike-replay';

/**
 * What Reddit changes about the game (the game's src/ui/host.ts has the website's values and what each entry means).
 * Reddit's app holds a post's web view upright and gives the page no way to turn it or go full screen
 * (reddit/docs/platform-notes.md); the pad is the arcade pad (docs/decisions.md 2026-11-23, 2026-11-25).
 * Only Pasture exists there, and there is no start menu: the page always opens straight into Pasture, the day's
 * course first, and the day's run comes first (M10, owner 2026-11-27: `modes`, `startMenu`, `dayFirst`). Competition
 * is not on Reddit for now: no menu, no `?mode=`, and none of its recorded games.
 *
 * Calls to this app's server (`/api/*`) go here too, as functions: `mayDiagnose` (./diagnostics.ts) asks whether the
 * player is on the subreddit's allow-list for the diagnostics menu, and `daily` (./daily.ts) which day the post is and
 * its course (M1). Another is Spike B's `spikeRunEnded`, a throwaway
 * (./spike-replay.ts): M5 puts the real run submission in its place.
 */
export const REDDIT_HOST: HostOverride = {
  modes: ['pasture'],
  upright: 'always',
  pad: 'arcade',
  fullscreen: false,
  install: false,
  startMenu: false,
  dayFirst: true,
  mayDiagnose: () => mayDiagnose(),
  daily: () => daily(),
  spikeRunEnded,
};
