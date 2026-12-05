import type { Daily } from '../game/daily';
import { isMode, MODES, type Mode } from '../game/modes';
import type { Board, BoardOf, DayRun, LibraryBoard, LibraryStandings, RunPlaced, RunVerdict, Streak } from '../game/day-run';
import type { RunLog } from '../game/runlog';
import type { Saved } from '../game/saved';
import { isPad, SHOWN_PADS, type PadId } from './controls';

/**
 * The host: everything the game's surroundings decide (reddit/docs/plan.md, M0; docs/decisions.md 2026-11-24).
 *
 * The game never asks where it is running. It reads a `Host`. With no config at all it gets `DEFAULT_HOST`, the
 * website: that is how the standalone build on function-bucket.com runs, with no server. Somewhere that embeds the
 * game (Reddit: reddit/app/src/host/) loads a script ahead of the game's own that sets `window.__sheepHost` to the
 * entries it changes, and `resolveHost` lays those over the default.
 *
 * Every call the game makes to a server goes here too, as a function whose default does nothing: the step that
 * first needs one adds it (M1 onward): `mayDiagnose`, `daily`, and the day's scored run (M5): `dayRun`, `runStart`,
 * `runCheckpoint`, `runEnd` and `verifyRun`; the day's board (M6): `board`; the player's streak (M11): `streak`; and the settings and "seen it" flags kept for the
 * player (M15): `saved`, `save`; and the login offered to a visitor who is not logged in (M14): `logIn`; and
 * joining the community from a result (M13): `mayJoin`, `join`; and the library's boards (M21): `libraryStandings`,
 * `libraryBoard`, `libraryStart`, `libraryCheckpoint`, `libraryEnd`; and a board's run, to watch it (S2): `boardRun`.
 */
export interface Host {
  /** The games offered, in the start menu and by `?mode=`. */
  modes: readonly Mode[];
  /** `'auto'`: the upright page only on a phone held upright. `'always'`: the page is held upright and cannot turn. */
  upright: 'auto' | 'always';
  /**
   * The one command pad there is (its pickers are hidden); or a list: the player picks among these, the first until
   * they do; or null: the player picks among all of them. The choice is kept. See `padsOffered`.
   */
  pad: PadId | readonly PadId[] | null;
  /** A tap on a phone may take the page full screen. */
  fullscreen: boolean;
  /** The start menu offers the home-screen install. */
  install: boolean;
  /**
   * The settings offer voice commands (docs/plan-voice.md, V3; src/ui/voice.ts). False: the row is not there, and
   * nothing of the recogniser is fetched for a player's game. Reddit's is yes too since 2026-12-04 (owner).
   */
  voice: boolean;
  /**
   * There is a start menu. False (Reddit, plan M10; owner 2026-11-27): the page opens straight into the daily game
   * (`hostMode` with nothing asked: Pasture), on the day's course where there is a day, and `?mode=` is not read. The
   * pad's home button, which has no menu to go to, is shown only to a player who may see diagnostics and opens that
   * popup (the button to it lives in the start menu).
   */
  startMenu: boolean;
  /**
   * The day's run comes first (Reddit, plan M10; owner 2026-11-27; src/ui/day-gate.ts). Where there is a day and its
   * run has not been finished on this device: `+` is off while that run is played, the game library button and the
   * library are off, and `+` and `new run` from any other course (a tutorial) lead to the day's. Once the day's run
   * is finished everything works as it does without this. (A first visit is asked whether to watch a
   * tutorial first, src/ui/welcome.ts, on every host, with this or without.) With it also: only the day's run is a scored
   * run (`runStart`, src/ui/day-run.ts); and `watch last run` ends on the result as it stood, not counted up again.
   */
  dayFirst: boolean;
  /**
   * May this player see the diagnostics menu, and with it replay mode (issue #46)? The website says yes to everyone.
   * Reddit asks its server, which looks the player's handle up in a list its moderators keep; until the answer comes,
   * and whenever it is no or the asking fails, the menu is not shown (src/ui/diag.ts `gateDiag`). It hides the menu
   * and is not security: a page's own code can be changed by whoever is running it.
   */
  mayDiagnose: () => Promise<boolean>;
  /**
   * The version of what the host has installed, for the diagnostics popup's report (owner 2026-11-30; src/ui/diag.ts),
   * or null where there is none: the website has only its build's name. Reddit's is the Devvit app's, `0.0.100`,
   * asked of its server the first time the popup is opened.
   */
  version: () => Promise<string | null>;
  /**
   * The day's course (plan M1; src/game/daily.ts), or null where there is none: the website has no daily, and neither
   * has a Reddit post made before there were any. Asked once, as the page loads. Reddit asks its server, which reads
   * it from the post's own data, so everyone in a post gets the same course and no device's clock is asked. With one,
   * the first game of each daily kind is laid on the day's course (src/ui/app.ts `startMode`); any game after it is a
   * course of its own, as always. It must settle, and soon: the start menu waits for it.
   */
  daily: () => Promise<Daily | null>;
  /**
   * The player's one scored attempt at the day (plan M5; Q4): `unused`, or `spent`. Asked once, as the page loads,
   * with `daily`. Reddit's server says, so it is the same on every device; a spent attempt means nothing is held back
   * and every run is practice. `logged-out` (plan M14): the visitor is not logged in, has no attempt, and plays as
   * practice with nothing held back; the page says so and offers `logIn`. null where nobody can say (the website; no
   * answer): the page then goes by what it remembers itself (src/ui/day-gate.ts).
   */
  dayRun: () => Promise<DayRun | null>;
  /**
   * The day's run has had its first input from the player: spend the attempt (plan M5: "at the first command").
   * True: it is the scored run, and `runCheckpoint` and `runEnd` follow. False (the website; spent already; logged
   * out; no answer): the run is practice and nothing more is sent. The game never waits for the answer to play.
   */
  runStart: (day: number) => Promise<boolean>;
  /** The scored run so far, every few seconds and when the page is hidden: a run closed mid-way counts as it stands (Q4a). */
  runCheckpoint: (day: number, log: RunLog) => void;
  /** The scored run has finished: its log, for the day's board. Answers its place, or null with no answer. */
  runEnd: (day: number, log: RunLog) => Promise<RunPlaced | null>;
  /**
   * `verify a run` in the diagnostics popup (plan M5, Q21): replay one stored run of a day on the server, by its
   * player's name (blank: the asker's own). null: there is no server to ask, and the popup has no such row.
   */
  verifyRun: ((day: number, username: string) => Promise<RunVerdict>) | null;
  /**
   * The day's board (plan M6): its best runs and the player's own place, shown in the "you have played today's run"
   * popup (src/ui/played.ts). null where there is none (the website; no answer): the popup then shows no board.
   * `top`: how many of the best runs, where not the usual five (the trophy button's popup asks for ten, src/ui/board.ts).
   */
  board: (day: number, top?: number) => Promise<Board | null>;
  /**
   * The player's streak (plan M11): days in a row whose run was on the day's board, and the longest there has been,
   * shown as one line in the "you have played today's run" popup (src/ui/played.ts). null where there is none (the
   * website; a player who is not logged in; no answer): the popup then says nothing of one.
   */
  streak: () => Promise<Streak | null>;
  /**
   * The settings and "seen it" flags kept for this player (plan M15; src/game/saved.ts, src/ui/saved.ts), as the
   * entries of the page's own storage. Asked once, as the page loads, and laid over the device's before anything reads
   * it: Reddit empties the device's with every new version of the app, and the server's copy brings them back. null
   * where nobody keeps them (the website; a player who is not logged in; no answer): the device's own are all there
   * is. It must settle, and soon: the page waits for it before it reads a setting.
   */
  saved: () => Promise<Saved | null>;
  /** Entries of the page's storage that changed, for the host to keep (plan M15). The website keeps nothing. */
  save: (entries: Saved) => void;
  /**
   * `log in` (plan M14), offered to a visitor the host said is not logged in (`dayRun`): open the surroundings' own
   * login. Reddit opens its login prompt. The website has nobody to log in, and does nothing.
   */
  logIn: () => void;
  /**
   * Is `join the community` offered on the result of a run (plan M13; src/ui/join.ts)? Asked once, as the page loads.
   * Reddit's server says: not to a visitor who is not logged in, and not to a player who pressed it before. The
   * website has no community to join and says no: it shows no such button.
   */
  mayJoin: () => Promise<boolean>;
  /**
   * `join the community` was pressed (plan M13): join the surroundings' community, Reddit the subreddit of the post.
   * True once the player has joined; false where there is none to join (the website) or it did not go through.
   */
  join: () => Promise<boolean>;
  /**
   * The library's boards (plan M21, owner 2026-11-28; src/ui/library.ts): every recorded game of the library has a
   * board of its own, and a player has one scored run a day on each, of which only the last is kept. This is the
   * player's standing on each: whether today's run is spent, and the place and points that stand. Asked each time the
   * library opens; `fresh` on the first ask of a page load, when no run of this page's can be under way, so the host
   * may count a run closed mid-way as it stood. null where there are no such boards (the website; no answer): the
   * library then shows none, and `play` is a game of the player's own as it always was.
   */
  libraryStandings: (fresh: boolean) => Promise<LibraryStandings | null>;
  /** One library game's board, by the recorded game's id: its best runs and the player's own row. null: none. */
  libraryBoard: (game: string, top?: number) => Promise<LibraryBoard | null>;
  /**
   * A run on a library game's course, begun by its `play`, has had its first input: spend today's scored run on it.
   * True: it is the scored run, the one before it stands no longer, and `libraryCheckpoint` and `libraryEnd` follow.
   * False (the website; spent today; logged out; no answer): the run is practice and nothing more is sent.
   */
  libraryStart: (game: string) => Promise<boolean>;
  /** The scored library run so far, every few seconds and when the page is hidden: closed mid-way, it counts as it stands. */
  libraryCheckpoint: (game: string, log: RunLog) => void;
  /** The scored library run has finished: its log, for the game's board. Answers its place, or null with no answer. */
  libraryEnd: (game: string, log: RunLog) => Promise<RunPlaced | null>;
  /**
   * `watch` on a row of a board (plan S2, owner 2026-11-28; src/ui/board.ts, library.ts): the log of the run at
   * `rank` on the day's board or a library game's, to be played as a replay. `username` is the row's: null when that
   * place is now somebody else's, when the run cannot be played on this version of the sim, when the asker's own run
   * of the day is still to play, or where there is no server (the website).
   */
  boardRun: (of: BoardOf, rank: number, username: string) => Promise<RunLog | null>;
}

/** What an embedding page sets on `window.__sheepHost`: only the entries it changes. */
export type HostOverride = Partial<Host>;

/** The two main games (owner 2026-11-25). */
export const MAIN_MODES: readonly Mode[] = ['pasture', 'competition'];

/** The website's games (owner 2026-11-28; Assault since 2026-11-30): Pasture on top, and Competition, Assault and Standoff City under the start menu's `more games`. Reddit names its own. */
export const WEBSITE_MODES: readonly Mode[] = [...MAIN_MODES, 'assault', 'standoff'];

/** Every game there is: what `?dev-mode=1` offers on a page with no config (main.ts). */
export const DEV_HOST: HostOverride = { modes: MODES };

/** The website: what the game does with no config. */
export const DEFAULT_HOST: Readonly<Host> = { modes: WEBSITE_MODES, upright: 'auto', pad: null, fullscreen: true, install: true, voice: true, startMenu: true, dayFirst: false, mayDiagnose: () => Promise.resolve(true), version: () => Promise.resolve(null), daily: () => Promise.resolve(null), dayRun: () => Promise.resolve(null), runStart: () => Promise.resolve(false), runCheckpoint: () => {}, runEnd: () => Promise.resolve(null), verifyRun: null, board: () => Promise.resolve(null), streak: () => Promise.resolve(null), saved: () => Promise.resolve(null), save: () => {}, logIn: () => {}, mayJoin: () => Promise.resolve(false), join: () => Promise.resolve(false), libraryStandings: () => Promise.resolve(null), libraryBoard: () => Promise.resolve(null), libraryStart: () => Promise.resolve(false), libraryCheckpoint: () => {}, libraryEnd: () => Promise.resolve(null), boardRun: () => Promise.resolve(null) };

type Checks<T> = { [K in keyof T]?: (value: unknown) => boolean };

/**
 * `base` with the entries of `override` laid over it. An entry is taken when `base` has that key and the value passes
 * the key's check (with no check: when it is of the same type as the base's, a function for a function). Anything
 * else is left out and reported through `warn`, so a bad config can change nothing it does not name correctly.
 */
export function layer<T extends object>(base: T, override: unknown, checks: Checks<T> = {}, warn: (message: string) => void = () => {}): T {
  const out = { ...base };
  if (override === undefined || override === null) return out;
  if (typeof override !== 'object') {
    warn(`the host config is not an object: ignored`);
    return out;
  }
  for (const [key, value] of Object.entries(override)) {
    if (!Object.hasOwn(base, key)) {
      warn(`unknown entry "${key}": ignored`);
      continue;
    }
    const k = key as keyof T;
    const ok = checks[k] ? checks[k](value) : typeof value === typeof base[k];
    if (ok) out[k] = value as T[keyof T];
    else warn(`entry "${key}" has a value the game cannot use: ignored`);
  }
  return out;
}

const HOST_CHECKS: Checks<Host> = {
  modes: (v) => Array.isArray(v) && v.length > 0 && v.every((m) => typeof m === 'string' && isMode(m)),
  upright: (v) => v === 'auto' || v === 'always',
  pad: (v) => v === null || isPad(v) || (Array.isArray(v) && v.length > 0 && v.every(isPad)),
  fullscreen: (v) => typeof v === 'boolean',
  install: (v) => typeof v === 'boolean',
  voice: (v) => typeof v === 'boolean',
  startMenu: (v) => typeof v === 'boolean',
  dayFirst: (v) => typeof v === 'boolean',
  mayDiagnose: (v) => typeof v === 'function',
  version: (v) => typeof v === 'function',
  daily: (v) => typeof v === 'function',
  dayRun: (v) => typeof v === 'function',
  runStart: (v) => typeof v === 'function',
  runCheckpoint: (v) => typeof v === 'function',
  runEnd: (v) => typeof v === 'function',
  verifyRun: (v) => v === null || typeof v === 'function',
  board: (v) => typeof v === 'function',
  streak: (v) => typeof v === 'function',
  saved: (v) => typeof v === 'function',
  save: (v) => typeof v === 'function',
  logIn: (v) => typeof v === 'function',
  mayJoin: (v) => typeof v === 'function',
  join: (v) => typeof v === 'function',
  libraryStandings: (v) => typeof v === 'function',
  libraryBoard: (v) => typeof v === 'function',
  libraryStart: (v) => typeof v === 'function',
  libraryCheckpoint: (v) => typeof v === 'function',
  libraryEnd: (v) => typeof v === 'function',
  boardRun: (v) => typeof v === 'function',
};

/** The host the game runs with: the website's, with `override` (the page's `window.__sheepHost`, if any) laid over it. */
export function resolveHost(override?: unknown, warn: (message: string) => void = (m) => console.warn(`[host] ${m}`)): Host {
  return layer<Host>(DEFAULT_HOST, override, HOST_CHECKS, warn);
}

/** The pads a host's `pad` entry lets the player have, the default first. One: there is nothing to pick. */
export function padsOffered(pad: Host['pad']): PadId[] {
  if (pad === null) return [...SHOWN_PADS];
  return typeof pad === 'string' ? [pad] : [...new Set(pad)];
}

/** A phone held upright: a touch screen, taller than wide, and narrow. */
export const UPRIGHT_QUERY = '(pointer: coarse) and (orientation: portrait) and (max-width: 600px)';

/** The page is laid out upright (game.css `html.upright`). `matches`: the page's `matchMedia(query).matches`. */
export function isUpright(host: Pick<Host, 'upright'>, matches: (query: string) => boolean): boolean {
  return host.upright === 'always' || matches(UPRIGHT_QUERY);
}

/** The game a page load opens behind the start menu, and the one `?mode=` asks for if this host offers it. */
export function hostMode(host: Pick<Host, 'modes'>, asked: Mode | null): { urlMode: Mode | null; mode: Mode } {
  const urlMode = asked && host.modes.includes(asked) ? asked : null;
  return { urlMode, mode: urlMode ?? (host.modes.includes('pasture') ? 'pasture' : host.modes[0]!) };
}

declare global {
  interface Window {
    /** Set by an embedding page's script before the game's own runs. The website sets nothing. */
    __sheepHost?: HostOverride;
  }
}
