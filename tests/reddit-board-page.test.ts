import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { mountBoardPage } from '../reddit/app/src/client/leaderboard-page';
import { mountSplash } from '../reddit/app/src/client/splash-page';
import { BOARD_PAGE_SAID, boardPageSaid, PAGE_BOARD_URL, PAGE_TOP } from '../reddit/app/src/shared/board-view';
import { parseBoard } from '../reddit/app/src/shared/splash-view';
import { boardKey, boardScore, memoryStore, runKey } from '../reddit/app/src/server/core/runs';
import { boardOf, topAsked } from '../reddit/app/src/server/core/board';
import { dailyCourse } from '../src/game/daily';
import { BOARD_FULL, BOARD_PAGE, type Board, type BoardRow } from '../src/game/day-run';
import { boardSaid } from '../src/ui/played';
import { PRACTICE_SAID } from '../src/ui/practice';

/** A document of just what the pages touch (the tests run in Node, with no DOM). */
function fakeDoc(ids: string[]) {
  interface El { id: string; textContent: string; hidden: boolean; className: string; children: El[]; listeners: ((e: unknown) => void)[]; addEventListener(type: string, fn: (e: unknown) => void): void; append(...els: El[]): void }
  const make = (id = ''): El => {
    let text = '';
    const el: El = {
      id, hidden: false, className: '', children: [], listeners: [],
      get textContent() { return this.children.length ? this.children.map((c) => c.textContent).join('|') : text; },
      set textContent(v: string) { text = v; this.children = []; },
      addEventListener(_type, fn) { this.listeners.push(fn); },
      append(...els) { this.children.push(...els); },
    };
    return el;
  };
  const els = new Map(ids.map((id) => [id, make(id)]));
  return { els, doc: { getElementById: (id: string) => els.get(id) ?? null, createElement: () => make() } as unknown as Document };
}
const PAGE_IDS = ['day', 'board-head', 'board-rows', 'board-note', 'board-you'];
const pageDoc = () => {
  const d = fakeDoc(PAGE_IDS);
  for (const id of ['day', 'board-rows', 'board-note', 'board-you']) d.els.get(id)!.hidden = true; // as leaderboard.html has them
  return d;
};

const row = (rank: number, username: string, score: number, you = false, verified = false): BoardRow => ({ rank, username, title: `Title ${rank}`, score, ticks: 1000, verified, you });
const answers = (by: Record<string, unknown>, calls: string[] = []): typeof fetch =>
  ((url: string) => {
    calls.push(url);
    if (!(url in by)) return Promise.reject(new Error('down'));
    return Promise.resolve({ ok: true, json: () => Promise.resolve(by[url]) });
  }) as unknown as typeof fetch;

/** A board of `n` runs as the server answers it to `asker`, by its own rules over a store in memory. */
async function served(n: number, asker: string | undefined, top: number): Promise<Board> {
  const store = memoryStore();
  for (let i = 0; i < n; i++) {
    const userId = `t2_p${i}`;
    const summary = { score: 100 + i * 10, penned: 1, ticks: 2000, won: true, bust: false };
    await store.set(runKey(4, userId), JSON.stringify({ state: 'finished', userId, username: `p${i}`, startedAt: 0, endedAt: 0, summary, verified: i === n - 1 }));
    await store.zAdd(boardKey(4), { member: userId, score: boardScore(summary.score, summary.ticks) });
  }
  return boardOf(store, 4, asker, (score) => `T${score}`, top);
}

describe('the board page (plan "the board page")', () => {
  it('asks for 25 runs, the most the server answers; the trophy popup keeps its ten', async () => {
    expect(PAGE_TOP).toBe(BOARD_PAGE);
    expect(BOARD_PAGE).toBe(25);
    expect(BOARD_FULL).toBe(10);
    expect(PAGE_BOARD_URL).toBe('/api/board?top=25');
    expect([topAsked('25'), topAsked('26'), topAsked('500'), topAsked('10'), topAsked(null)]).toEqual([25, 25, 25, 10, 5]);
    const b = await served(31, 't2_p2', topAsked('25'));
    expect(b.of).toBe(31);
    expect(b.top.map((r) => r.rank)).toEqual(Array.from({ length: 25 }, (_, i) => i + 1));
    expect(b.top[0]).toMatchObject({ username: 'p30', score: 400, verified: true });
    expect(b.you).toMatchObject({ rank: 29, username: 'p2', you: true });
    expect((await served(31, 't2_p2', topAsked('10'))).top).toHaveLength(10);
  });

  it("says the heading in the game's own words and a row in the popups' five columns", async () => {
    const b = await served(31, 't2_p2', 25);
    const said = boardPageSaid({ board: parseBoard({ board: b }) });
    const game = boardSaid(b);
    expect(said.head).toBe(game.head);
    expect(said.head).toBe("today's board · you are 29 of 31");
    expect(said.lines).toHaveLength(25);
    expect(said.lines).toEqual(game.lines.filter((l) => !l.below).map(({ below: _b, ...l }) => l));
    expect(said.lines[0]).toEqual({ place: '1', name: 'p30', title: 'T400', points: '400', tick: '✓', you: false });
    expect(Object.keys(said.lines[0]!)).toEqual(['place', 'name', 'title', 'points', 'tick', 'you']); // no length of the run
    // the player's own row, outside the 25, is pinned
    expect(said.pinned).toEqual({ place: '29', name: 'p2', title: 'T120', points: '120', tick: '', you: true });
    expect(said.note).toBe('');
  });

  it('marks the own row among the rows and pins nothing then', async () => {
    const said = boardPageSaid({ board: parseBoard({ board: await served(31, 't2_p28', 25) }) });
    expect(said.pinned).toBeNull();
    expect(said.lines.filter((l) => l.you)).toEqual([{ place: '3', name: 'p28', title: 'T380', points: '380', tick: '', you: true }]);
    expect(said.head).toBe("today's board · you are 3 of 31");
  });

  it('says so while asking, for an empty board, a visitor who is not logged in and a board that could not be read', () => {
    expect(boardPageSaid({})).toEqual({ head: BOARD_PAGE_SAID.asking, lines: [], pinned: null, note: '' });
    expect(boardPageSaid({ board: null })).toEqual({ head: "today's board", lines: [], pinned: null, note: BOARD_PAGE_SAID.none });
    expect(boardPageSaid({ board: { of: 0, top: [], you: null }, run: { state: 'unused' } })).toEqual({ head: "today's board · no runs on it yet", lines: [], pinned: null, note: BOARD_PAGE_SAID.empty });
    const loggedOut = boardPageSaid({ board: { of: 2, top: [row(1, 'ann', 9), row(2, 'bob', 3)], you: null }, run: { state: 'logged-out' } });
    expect(loggedOut).toMatchObject({ head: "today's board · 2 runs", pinned: null, note: BOARD_PAGE_SAID.login });
    expect(loggedOut.lines).toHaveLength(2);
    expect(BOARD_PAGE_SAID.login).toBe(PRACTICE_SAID.offer); // the game's own words
    expect(boardPageSaid({ board: { of: 0, top: [], you: null }, run: { state: 'logged-out' } }).note).toBe(BOARD_PAGE_SAID.login);
  });

  it('draws the day, the heading, the rows and the pinned row from the two answers', async () => {
    const { els, doc } = pageDoc();
    const calls: string[] = [];
    const b = await served(31, 't2_p2', 25);
    const done = mountBoardPage(doc, { postData: dailyCourse(4), fetcher: answers({ '/api/board?top=25': { board: b }, '/api/day': { daily: dailyCourse(4), run: { state: 'spent', score: 120 } } }, calls) });
    // before anything answers: the day, and that the board is asked for
    expect(els.get('day')).toMatchObject({ textContent: 'Day #4 · Mon 30 Nov', hidden: false });
    expect(els.get('board-head')!.textContent).toBe(BOARD_PAGE_SAID.asking);
    expect(els.get('board-rows')!.hidden).toBe(true);
    await done;
    expect(calls.sort()).toEqual(['/api/board?top=25', '/api/day']);
    expect(els.get('board-head')!.textContent).toBe("today's board · you are 29 of 31");
    const rows = els.get('board-rows')!;
    expect(rows.hidden).toBe(false);
    expect(rows.children).toHaveLength(25);
    expect(rows.children[0]!.textContent).toBe('1|p30|T400|400|✓');
    expect(rows.children[24]!.textContent).toBe('25|p6|T160|160|');
    expect(rows.children.some((r) => r.className === 'you')).toBe(false);
    expect(els.get('board-you')).toMatchObject({ hidden: false, textContent: '29|p2|T120|120|' });
    expect(els.get('board-note')!.hidden).toBe(true);
  });

  it('says the board could not be read when the server is down or late, and never throws', async () => {
    for (const fetcher of [answers({}), ((_url: string, init: { signal: AbortSignal }) => new Promise((_res, rej) => init.signal.addEventListener('abort', () => rej(new Error('aborted'))))) as unknown as typeof fetch, answers({ '/api/board?top=25': { board: null }, '/api/day': 'x' })]) {
      const { els, doc } = pageDoc();
      await mountBoardPage(doc, { postData: null, fetcher, patience: 20 });
      expect(els.get('day')!.hidden).toBe(true);
      expect(els.get('board-head')!.textContent).toBe("today's board");
      expect(els.get('board-note')).toMatchObject({ hidden: false, textContent: BOARD_PAGE_SAID.none });
      expect(els.get('board-rows')!.hidden).toBe(true);
      expect(els.get('board-you')!.hidden).toBe(true);
    }
  });

  it('is told to a visitor who is not logged in, with the rows', async () => {
    const { els, doc } = pageDoc();
    await mountBoardPage(doc, { postData: dailyCourse(4), fetcher: answers({ '/api/board?top=25': { board: await served(3, undefined, 25) }, '/api/day': { daily: dailyCourse(4), run: { state: 'logged-out' } } }) });
    expect(els.get('board-head')!.textContent).toBe("today's board · 3 runs");
    expect(els.get('board-rows')!.children).toHaveLength(3);
    expect(els.get('board-note')).toMatchObject({ hidden: false, textContent: "log in to play for today's board" });
    expect(els.get('board-you')!.hidden).toBe(true);
  });

  it("is opened by the splash's `full board`, which is given the tap", async () => {
    const { els, doc } = fakeDoc(['day', 'result', 'play-button', 'login', 'streak', 'board', 'board-head', 'board-open', 'board-rows', 'by']);
    const taps: unknown[] = [];
    let played = 0;
    await mountSplash(doc, { postData: dailyCourse(4), open: () => played++, openBoard: (event) => taps.push(event), fetcher: answers({}) });
    expect(els.get('board-open')!.textContent).toBe('full board ›');
    const tap = { type: 'click' };
    els.get('board-open')!.listeners.forEach((fn) => fn(tap));
    expect(taps).toEqual([tap]);
    expect(played).toBe(0);
  });

  it('has its markup, its entry point and its place on the splash', () => {
    const read = (file: string) => readFileSync(new URL(`../reddit/app/${file}`, import.meta.url), 'utf8');
    const html = read('src/client/leaderboard.html');
    for (const id of PAGE_IDS) expect(html).toContain(`id="${id}"`);
    expect(html).toContain(BOARD_PAGE_SAID.asking);
    expect((JSON.parse(read('devvit.json')) as { post: { entrypoints: Record<string, unknown> } }).post.entrypoints.leaderboard).toEqual({ entry: 'leaderboard.html' });
    expect(read('src/client/splash.html')).toContain(`id="board-open">${BOARD_PAGE_SAID.open} ›</button>`);
    expect(read('src/client/splash.ts')).toContain("requestExpandedMode(event, 'leaderboard')");
  });
});
