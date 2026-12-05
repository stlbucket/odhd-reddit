import type { HostOverride } from '../../../../src/ui/host';
import { board, boardRun } from './board';
import { daily, dayRun } from './daily';
import { join, mayJoin } from './join';
import { libraryBoard, libraryCheckpoint, libraryEnd, libraryRun, libraryStandings, libraryStart } from './library';
import { logIn } from './login';
import { appVersion, mayDiagnose } from './diagnostics';
import { runCheckpoint, runEnd, runStart, verifyRun } from './run';
import { save, saved } from './settings';
import { streak } from './streak';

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
 * its course (M1), with `dayRun`, whether the player's one scored attempt at it is spent (M5, the same request). The day's
 * scored run goes through ./run.ts: `runStart`, `runCheckpoint`, `runEnd`, and `verifyRun` for the diagnostics popup.
 * The day's board (M6) is ./board.ts: `board`. The player's streak (M11) is ./streak.ts: `streak`. The settings and
 * "seen it" flags the server keeps for the player (M15) are ./settings.ts: `saved`, `save`. A visitor who is not logged
 * in (M14: `dayRun` says `logged-out`) is offered Reddit's login prompt, ./login.ts: `logIn`.
 * `join the community` on a result (M13) is ./join.ts: `mayJoin`, `join`. The library's boards (M21), one a recorded
 * game, are ./library.ts: `libraryStandings`, `libraryBoard`, `libraryStart`, `libraryCheckpoint`, `libraryEnd`.
 */
export const REDDIT_HOST: HostOverride = {
  modes: ['pasture'],
  upright: 'always',
  pad: 'arcade',
  fullscreen: false,
  install: false,
  // voice commands are offered here too (owner 2026-12-04; docs/plan-voice.md, V7): the Reddit app on an iPhone heard 18 of 18
  voice: true,
  startMenu: false,
  dayFirst: true,
  mayDiagnose: () => mayDiagnose(),
  version: () => appVersion(),
  daily: () => daily(),
  dayRun: () => dayRun(),
  runStart: (day) => runStart(day),
  runCheckpoint: (day, log) => runCheckpoint(day, log),
  runEnd: (day, log) => runEnd(day, log),
  verifyRun: (day, username) => verifyRun(day, username),
  board: (day, top) => board(day, undefined, top),
  streak: () => streak(),
  saved: () => saved(),
  save: (entries) => save(entries),
  logIn: () => logIn(),
  mayJoin: () => mayJoin(),
  join: () => join(),
  libraryStandings: (fresh) => libraryStandings(fresh),
  libraryBoard: (game, top) => libraryBoard(game, top),
  libraryStart: (game) => libraryStart(game),
  libraryCheckpoint: (game, log) => libraryCheckpoint(game, log),
  libraryEnd: (game, log) => libraryEnd(game, log),
  boardRun: (of, rank, username) => ('game' in of ? libraryRun(of.game, rank, username) : boardRun(rank, username)),
};
