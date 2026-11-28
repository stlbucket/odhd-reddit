/**
 * What the board page says (reddit/docs/plan.md, "the board page"): the one copy of its words and states, read from
 * what the server answers to `GET /api/board?top=25` and `GET /api/day`. Pure, and it imports nothing of Devvit or
 * the game, only the splash's own reading of those answers (./splash-view.ts): the page stays small. The heading is
 * the game's own (`boardSaid` of the game's src/ui/played.ts) and a row has the popups' five columns; the game
 * repo's tests/reddit-board-page.test.ts holds them together. It decides no rule: places and titles are the server's
 * (src/server/core/board.ts).
 */
import {
  boardHead,
  LOGIN_LINE,
  type SplashBoard,
  type SplashLine,
  type SplashRow,
  type SplashRun,
} from './splash-view';

/** How many of the day's best runs the page asks for (owner 2026-11-28): the game's `BOARD_PAGE`, the most the server answers. */
export const PAGE_TOP = 25;
/** The request the page makes for its rows. */
export const PAGE_BOARD_URL = `/api/board?top=${PAGE_TOP}`;

export const BOARD_PAGE_SAID = {
  /** On the splash, beside the heading of its best three: opens this page. */
  open: 'full board',
  /** Until the board answers. */
  asking: "today's board · asking…",
  /** No board came: the request failed, was late, or the post has no day. */
  none: 'the board could not be read: try again in a moment',
  /** Nobody has a run with points yet. */
  empty: 'no runs on it yet: be the first',
  /** To a visitor who is not logged in. */
  login: LOGIN_LINE,
};

/** What has been answered so far. A part left out has not been answered yet; null: it could not be read. */
export interface BoardPageState {
  board?: SplashBoard | null;
  run?: SplashRun | null;
}

export interface BoardPageSaid {
  /** `today's board · you are 14 of 31`, or that it is being asked for. */
  head: string;
  /** The best runs, the first the best. */
  lines: SplashLine[];
  /** The asker's own row when it is not among `lines`: pinned at the foot of the page. */
  pinned: SplashLine | null;
  /** One line under the rows, or empty: no board, an empty board, or that the visitor is not logged in. */
  note: string;
}

const line = (r: SplashRow): SplashLine => ({
  place: String(r.rank),
  name: r.username,
  title: r.title,
  points: r.score.toLocaleString('en-US'),
  tick: r.verified ? '✓' : '',
  you: r.you,
});

/** What the page shows for `state`. */
export function boardPageSaid(state: BoardPageState): BoardPageSaid {
  const { board, run } = state;
  if (board === undefined)
    return { head: BOARD_PAGE_SAID.asking, lines: [], pinned: null, note: '' };
  if (board === null)
    return { head: "today's board", lines: [], pinned: null, note: BOARD_PAGE_SAID.none };
  const top = board.top.slice(0, PAGE_TOP);
  const note =
    run?.state === 'logged-out'
      ? BOARD_PAGE_SAID.login
      : board.of === 0
        ? BOARD_PAGE_SAID.empty
        : '';
  return {
    head: boardHead(board),
    lines: top.map(line),
    pinned: board.you && !top.some((r) => r.you) ? line(board.you) : null,
    note,
  };
}
