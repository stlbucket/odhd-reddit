import type { RunLog } from './runlog';

/**
 * The day's scored run, as the game and a server speak of it (reddit/docs/plan.md, M5): what the page is told about
 * the player's one attempt, and what a server answers when a run is begun, ended or verified. Types and limits only:
 * the game reaches a server through its host (src/ui/host.ts), and the Reddit server's own rules are in
 * reddit/app/src/server/core/runs.ts. Pure and DOM-free.
 */

/** The longest run a server takes: about five and a half minutes of play. */
export const MAX_RUN_TICKS = 20_000;
/** The biggest run log a server takes, as JSON text. A log is a few hundred bytes; this is a guard, not a budget. */
export const MAX_LOG_BYTES = 64_000;
/** The time floor (owner 2026-11-27): a won run is at least this long, 10 seconds. The fastest recorded win is 19 s. */
export const MIN_WIN_TICKS = 600;
/** The page stores the run so far about this often, in ticks of the run: every 5 seconds. */
export const CHECKPOINT_TICKS = 300;

/**
 * The player's one scored attempt at a day: still to be played, or spent (played, abandoned, or under way elsewhere).
 * `logged-out` (plan M14): the visitor is not logged in and has no attempt; every run of theirs is practice.
 */
export interface DayRun {
  state: 'unused' | 'spent' | 'logged-out';
  /** The points it is listed with, once spent and listed. */
  score?: number;
}

/** What a server answers when a finished run is handed in. */
export interface RunPlaced {
  /** It is on the day's board. False: it was practice, or it was refused (`reason`). */
  scored: boolean;
  /** Its place on the day's board, 1 the best, of `of` runs. */
  rank?: number;
  of?: number;
  reason?: string;
}

/** What a server answers when a stored run is replayed (the leaders' check, and `verify a run`). */
export type RunVerdict =
  | {
      ok: true;
      day: number;
      username: string;
      /** `finished`, or `abandoned`: closed mid-way, counted as it stood at its last checkpoint. */
      state: string;
      /**
       * `match`: the replay reached the claimed result. `mismatch`: it reached another, which is now the run's score.
       * `out-of-time`: the replay hit the server's time limit, so nothing is known and the run stays unverified.
       * `unreplayable`: the log cannot be replayed (another sim version).
       */
      outcome: 'match' | 'mismatch' | 'out-of-time' | 'unreplayable';
      verified: boolean;
      claimed: number;
      replayed: number | null;
      ticks: number;
      ticksReplayed: number;
      ms: number;
      message?: string;
    }
  | { ok: false; reason: string; message: string };

/** A run log, as it is posted with its day. */
export interface RunBody {
  day: number;
  log: RunLog;
}

/**
 * A player's streak, as a server answers it (plan M11): days in a row whose run was on the day's board. Only a run of
 * the newest day's post counts, and only one with points.
 */
export interface Streak {
  /** Days in a row up to the newest day; while that day is still to be played, up to the day before it. */
  current: number;
  /** The longest there has been. */
  best: number;
  /** The newest day counts already. */
  today: boolean;
}

/** How many of the day's best runs a board shows (owner 2026-11-27, plan M6), ahead of the asker's own row. */
export const BOARD_TOP = 5;

/** How many the day's board shows when it is asked for by itself (owner 2026-11-27: the trophy button's popup). */
export const BOARD_FULL = 10;

/** How many the board page lists (owner 2026-11-28, plan "the board page"): the most a server answers, each row a read of its run. */
export const BOARD_PAGE = 25;

/** One run on a day's board. */
export interface BoardRow {
  /** Its place, 1 the best. */
  rank: number;
  username: string;
  /** The title its score earns on the day's course (src/game/rank.ts): `Trial Champion`. */
  title: string;
  score: number;
  /** The run's length, in ticks. */
  ticks: number;
  /** The server replayed it: the score is the replay's own. */
  verified: boolean;
  /** It is the asker's. */
  you: boolean;
}

/**
 * A day's board, as a server answers it (plan M6): the best `BOARD_TOP` runs and the asker's own. A run of no points
 * is on no board: it has no row, is not counted in `of`, and its player has no place (`you: null`).
 */
export interface Board {
  day: number;
  /** How many runs are on the board. */
  of: number;
  /** The best, the first the best. */
  top: BoardRow[];
  /** The asker's own row, in `top` or below it; null: not logged in, not played, or a run of no points. */
  you: BoardRow | null;
}

/**
 * The library's boards (plan M21, owner 2026-11-28): every recorded game of the library has a board of its own, kept
 * for as long as the sim's version stands. A player has one scored run a day on each, and only their last one is
 * kept: its score stands on the board, whether or not it is the better.
 */

/** How many of a library game's best runs its board shows in the library's popup. */
export const LIBRARY_TOP = 10;

/** A player's standing on one library game's board. */
export interface LibraryStanding {
  /** Today's scored run on it is spent (played, closed mid-way, or under way): any other today is practice. */
  today: boolean;
  /** The points of the run that stands; null: none, or a run of no points, which is on no board. */
  score: number | null;
  /** Its place, 1 the best; null with no points. */
  rank: number | null;
  /** How many runs are on the board. */
  of: number;
  /** The board's best run, as the game's card in the library shows it; null: no runs on it. */
  leader: BoardRow | null;
  /** The asker's own row, which may be the leader's; null: not logged in, or no run of theirs with points. */
  you: BoardRow | null;
}

/** A player's standing on every library game that has a board, by the recorded game's id. */
export interface LibraryStandings {
  /** The visitor is not logged in: no scored run, every game is practice. */
  loggedOut: boolean;
  games: Record<string, LibraryStanding>;
}

/** One library game's board: a `Board` with the recorded game's id for its day. */
export interface LibraryBoard {
  game: string;
  of: number;
  top: BoardRow[];
  you: BoardRow | null;
}

/**
 * Which board a run is on, when one of its rows is asked for to be watched (plan S2, owner 2026-11-28): a day's, or a
 * library game's by the recorded game's id.
 */
export type BoardOf = { day: number } | { game: string };

/** A run log, as it is posted with its library game. */
export interface LibraryBody {
  game: string;
  log: RunLog;
}
