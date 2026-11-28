// The board page (reddit/docs/plan.md, "the board page"), with nothing of Devvit in it: leaderboard.ts hands it
// Reddit's post data, leaderboard-preview.ts the local preview's. The name and the day are in the markup or the post
// and need no answer; the rows come from `GET /api/board?top=25` and whether the visitor is logged in from
// `GET /api/day`, asked together. What is said is ../shared/board-view.ts's. It loads no game code.
import { splashDay } from '../shared/day-label';
import {
  boardPageSaid,
  PAGE_BOARD_URL,
  type BoardPageState,
} from '../shared/board-view';
import {
  parseBoard,
  parseRun,
  SPLASH_PATIENCE,
  type SplashLine,
} from '../shared/splash-view';

export interface BoardPageDeps {
  /** The post's own data: the day is read from it, with no request. */
  postData: unknown;
  fetcher?: typeof fetch;
  patience?: number;
}

/** One answer as JSON, or null: a failed request, an error status, or nothing within `patience` ms. Never throws. */
async function ask(
  fetcher: typeof fetch,
  url: string,
  patience: number
): Promise<unknown> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), patience);
  try {
    const res = await fetcher(url, { cache: 'no-store', signal: stop.signal });
    return res.ok ? ((await res.json()) as unknown) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function fill(doc: Document, row: HTMLElement, line: SplashLine): void {
  row.textContent = '';
  for (const [name, text] of [
    ['place', line.place],
    ['name', line.name],
    ['title', line.title],
    ['points', line.points],
    ['tick', line.tick],
  ] as const) {
    const cell = doc.createElement('span');
    cell.className = name;
    cell.textContent = text;
    row.append(cell);
  }
}

function draw(doc: Document, state: BoardPageState): void {
  const said = boardPageSaid(state);
  const head = doc.getElementById('board-head');
  if (head) head.textContent = said.head;
  const rows = doc.getElementById('board-rows');
  if (rows) {
    rows.textContent = '';
    for (const line of said.lines) {
      const row = doc.createElement('li');
      if (line.you) row.className = 'you';
      fill(doc, row, line);
      rows.append(row);
    }
    rows.hidden = said.lines.length === 0;
  }
  const pinned = doc.getElementById('board-you');
  if (pinned) {
    if (said.pinned) fill(doc, pinned, said.pinned);
    else pinned.textContent = '';
    pinned.hidden = said.pinned === null;
  }
  const note = doc.getElementById('board-note');
  if (note) {
    note.textContent = said.note;
    note.hidden = said.note === '';
  }
}

/** Draw the page and ask the server for the board. Resolves when both parts are answered or given up on. */
export function mountBoardPage(doc: Document, deps: BoardPageDeps): Promise<void> {
  const fetcher = deps.fetcher ?? ((url, init) => fetch(url, init));
  const patience = deps.patience ?? SPLASH_PATIENCE;

  const day = doc.getElementById('day');
  const label = splashDay(deps.postData);
  if (day && label) {
    day.textContent = label;
    day.hidden = false;
  }

  const state: BoardPageState = {};
  draw(doc, state);
  return Promise.all([
    ask(fetcher, PAGE_BOARD_URL, patience).then((body) => {
      state.board = parseBoard(body);
      draw(doc, state);
    }),
    ask(fetcher, '/api/day', patience).then((body) => {
      state.run = parseRun(body);
      draw(doc, state);
    }),
  ]).then(() => {
    console.info(
      `[board-page] shown: ${state.board ? `${state.board.of} on the board, ${state.board.top.length} listed, the asker ${state.board.you ? `is place ${state.board.you.rank}` : 'has no place'}` : 'no board'}`
    );
  });
}
