// The splash's page (reddit/docs/plan.md, M8), with nothing of Devvit in it: splash.ts hands it Reddit's post data and
// expanded mode, splash-preview.ts the local preview's. The name, the day and Play are in the markup and need no
// answer; the card's result, the streak and the board are filled in as the server answers each (the three requests
// go out together, and one that fails or is late leaves its part as it was). What is said is ../shared/splash-view.ts's.
import { BOARD_PAGE_SAID } from '../shared/board-view';
import { splashDay } from '../shared/day-label';
import {
  ATTRIBUTION,
  parseBoard,
  parseRun,
  parseStreak,
  SPLASH_PATIENCE,
  splashSaid,
  type SplashState,
} from '../shared/splash-view';

export interface SplashDeps {
  /** The post's own data: the day is read from it, with no request. */
  postData: unknown;
  /** Play, and Practice: open the game. It is given the tap itself (Reddit opens expanded mode only on one). */
  open(event: MouseEvent): void;
  /** `full board`: open the board page (plan "the board page"). Given the tap itself, as `open` is. */
  openBoard(event: MouseEvent): void;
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

function draw(doc: Document, state: SplashState): void {
  const said = splashSaid(state);
  const set = (id: string, text: string): void => {
    const el = doc.getElementById(id);
    if (!el) return;
    el.textContent = text;
    el.hidden = text === '';
  };
  set('result', said.result);
  set('login', said.login);
  set('streak', said.streak);
  const button = doc.getElementById('play-button');
  if (button) button.textContent = said.button;
  const board = doc.getElementById('board');
  const rows = doc.getElementById('board-rows');
  if (!board || !rows) return;
  board.hidden = said.board === null;
  if (!said.board) return;
  const head = doc.getElementById('board-head');
  if (head) head.textContent = said.board.head;
  rows.textContent = '';
  for (const line of said.board.lines) {
    const row = doc.createElement('li');
    if (line.you) row.className = 'you';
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
    rows.append(row);
  }
}

/** Draw the splash and ask the server for the rest. Resolves when every part is answered or given up on. */
export function mountSplash(doc: Document, deps: SplashDeps): Promise<void> {
  const fetcher = deps.fetcher ?? ((url, init) => fetch(url, init));
  const patience = deps.patience ?? SPLASH_PATIENCE;

  const day = doc.getElementById('day');
  const label = splashDay(deps.postData);
  if (day && label) {
    day.textContent = label;
    day.hidden = false;
  }
  const by = doc.getElementById('by');
  if (by) by.textContent = ATTRIBUTION;
  doc
    .getElementById('play-button')
    ?.addEventListener('click', (event) => deps.open(event));
  const more = doc.getElementById('board-open');
  if (more) more.textContent = `${BOARD_PAGE_SAID.open} ›`;
  more?.addEventListener('click', (event) => deps.openBoard(event));

  const state: SplashState = {};
  draw(doc, state);
  const part = async (
    url: string,
    take: (body: unknown) => void
  ): Promise<void> => {
    take(await ask(fetcher, url, patience));
    draw(doc, state);
  };
  return Promise.all([
    part('/api/day', (body) => (state.run = parseRun(body))),
    part('/api/board', (body) => (state.board = parseBoard(body))),
    part('/api/streak', (body) => (state.streak = parseStreak(body))),
  ]).then(() => {
    console.info(
      `[splash] shown: ${state.run ? `the day's run is ${state.run.state}` : 'no run answered'}, ${state.board ? `${state.board.of} on the board` : 'no board'}, ${state.streak ? 'a streak' : 'no streak'}`
    );
  });
}
