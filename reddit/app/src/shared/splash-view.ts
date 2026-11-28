/**
 * What the splash says (reddit/docs/plan.md, M8): the one copy of its words and states, read from what the server
 * answers to `GET /api/day`, `/api/board` and `/api/streak`. Pure, and it imports nothing (not Devvit, not the game):
 * the splash stays small. Its words for the board's heading and the streak are the game's own, of the "you have
 * played today's run" popup (the game's src/ui/played.ts `boardSaid`, `streakSaid`); the game repo's
 * tests/reddit-splash.test.ts holds the two together. It decides no rule: places, titles and the streak are the
 * server's (src/server/core/board.ts, streak.ts).
 */

/** How many of the day's best runs the splash shows (owner 2026-11-27: the top three). */
export const SPLASH_TOP = 3;
/** The attribution line (owner 2026-11-27). */
export const ATTRIBUTION = 'by Function Bucket';
/** How long the splash waits for each answer, in ms. After that the part it would have filled stays as it was. */
export const SPLASH_PATIENCE = 4000;
/** Under the button, to a visitor who is not logged in (plan M14; owner 2026-11-27; the game's practice.ts `PRACTICE_SAID.offer`). */
export const LOGIN_LINE = "log in to play for today's board";

/** The player's attempt at the day (the game's `DayRun`). */
export interface SplashRun {
  /** `logged-out` (plan M14): the visitor is not logged in and has no attempt. */
  state: 'unused' | 'spent' | 'logged-out';
  score?: number;
}
/** One run on the day's board (the game's `BoardRow`, without its length). */
export interface SplashRow {
  rank: number;
  username: string;
  title: string;
  score: number;
  verified: boolean;
  you: boolean;
}
/** The day's board (the game's `Board`). */
export interface SplashBoard {
  of: number;
  top: SplashRow[];
  you: SplashRow | null;
}
/** The player's streak (the game's `Streak`). */
export interface SplashStreak {
  current: number;
  best: number;
  today: boolean;
}

/** What has been answered so far. A part left out has not been answered, or could not be read. */
export interface SplashState {
  run?: SplashRun | null;
  board?: SplashBoard | null;
  streak?: SplashStreak | null;
}

export interface SplashLine {
  place: string;
  name: string;
  title: string;
  points: string;
  /** A tick: the server replayed this run. */
  tick: string;
  you: boolean;
}

export interface SplashSaid {
  /**
   * The game's card: `Play` while the day's run is to be played, `Practice` once it is spent, and to a visitor who is
   * not logged in (plan M14), whose every run is practice.
   */
  button: 'Play' | 'Practice';
  /** `log in to play for today's board`, under the button, to a visitor who is not logged in; else empty. */
  login: string;
  /** Once spent: what the run came to, `Trial Champion · 12,345 points`. Empty until then. */
  result: string;
  /** `streak · 3 days · best 7`, or empty: no streak to speak of (not logged in, not answered, or never a day yet). */
  streak: string;
  /** The board: its heading and the best three. null: not answered. */
  board: { head: string; lines: SplashLine[] } | null;
}

const points = (n: number): string => n.toLocaleString('en-US');

/** `streak · 3 days · best 7` (the game's `streakSaid`). */
export const streakLine = (s: SplashStreak): string =>
  `streak · ${s.current} ${s.current === 1 ? 'day' : 'days'} · best ${s.best}`;

/** `today's board · you are 4 of 12` (the heading of the game's `boardSaid`). */
export const boardHead = (b: SplashBoard): string =>
  b.you
    ? `today's board · you are ${b.you.rank} of ${b.of}`
    : b.of > 0
      ? `today's board · ${b.of} ${b.of === 1 ? 'run' : 'runs'}`
      : "today's board · no runs on it yet";

/** What the splash shows for `state`. With nothing answered it is the plain splash: Play, and nothing else. */
export function splashSaid(state: SplashState): SplashSaid {
  const { run, board, streak } = state;
  const spent = run?.state === 'spent';
  const loggedOut = run?.state === 'logged-out';
  let result = '';
  if (spent) {
    if (typeof run.score === 'number') {
      const title = board?.you?.title ?? '';
      result = `${title ? `${title} · ` : ''}${points(run.score)} points`;
    } else result = "today's run is played";
  }
  return {
    button: spent || loggedOut ? 'Practice' : 'Play',
    login: loggedOut ? LOGIN_LINE : '',
    result,
    streak: streak && (streak.current > 0 || streak.best > 0) ? streakLine(streak) : '',
    board: board
      ? {
          head: boardHead(board),
          lines: board.top.slice(0, SPLASH_TOP).map((r) => ({
            place: String(r.rank),
            name: r.username,
            title: r.title,
            points: points(r.score),
            tick: r.verified ? '✓' : '',
            you: r.you,
          })),
        }
      : null,
  };
}

const record = (v: unknown): Record<string, unknown> | null =>
  v !== null && typeof v === 'object' ? (v as Record<string, unknown>) : null;
const count = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0;

/** The attempt out of what `GET /api/day` answered, or null for anything that is not one. */
export function parseRun(body: unknown): SplashRun | null {
  const run = record(record(body)?.run);
  if (!run) return null;
  if (run.state === 'logged-out') return { state: run.state };
  if (run.state !== 'unused' && run.state !== 'spent') return null;
  return typeof run.score === 'number'
    ? { state: run.state, score: run.score }
    : { state: run.state };
}

function parseRow(v: unknown): SplashRow | null {
  const r = record(v);
  if (
    !r ||
    typeof r.rank !== 'number' ||
    typeof r.score !== 'number' ||
    typeof r.username !== 'string'
  )
    return null;
  return {
    rank: r.rank,
    username: r.username,
    title: typeof r.title === 'string' ? r.title : '',
    score: r.score,
    verified: r.verified === true,
    you: r.you === true,
  };
}

/** The board out of what `GET /api/board` answered, or null for anything that is not one. */
export function parseBoard(body: unknown): SplashBoard | null {
  const b = record(record(body)?.board);
  if (!b || typeof b.of !== 'number' || !Array.isArray(b.top)) return null;
  const top: SplashRow[] = [];
  for (const v of b.top) {
    const row = parseRow(v);
    if (!row) return null;
    top.push(row);
  }
  return { of: b.of, top, you: parseRow(b.you) };
}

/** The streak out of what `GET /api/streak` answered, or null for anything that is not one. */
export function parseStreak(body: unknown): SplashStreak | null {
  const s = record(record(body)?.streak);
  if (!s || !count(s.current) || !count(s.best)) return null;
  return { current: s.current, best: s.best, today: s.today === true };
}
