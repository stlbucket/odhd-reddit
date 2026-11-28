import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { mountSplash } from '../reddit/app/src/client/splash-page';
import { boardHead, LOGIN_LINE, parseBoard, parseRun, parseStreak, SPLASH_TOP, splashSaid, streakLine } from '../reddit/app/src/shared/splash-view';
import type { Board, BoardRow } from '../src/game/day-run';
import { boardSaid, streakSaid } from '../src/ui/played';
import { PRACTICE_SAID } from '../src/ui/practice';
import { dateOfDay, DAY_ONE, dayLabel, splashDay } from '../reddit/app/src/shared/day-label';
import { dailyCourse, DAY_ONE as GAME_DAY_ONE, dayDate, dayLabel as gameDayLabel } from '../src/game/daily';

describe("the splash's day line (plan M10)", () => {
  it('names the day as the post title does', () => {
    expect(dayLabel(1)).toBe('Day #1 · Fri 27 Nov');
    expect(dayLabel(4)).toBe('Day #4 · Mon 30 Nov');
    expect(dayLabel(36)).toBe('Day #36 · Fri 1 Jan');
  });

  it("counts days from the game's Day 1, as the game does", () => {
    expect(DAY_ONE).toBe(GAME_DAY_ONE);
    for (const day of [1, 2, 5, 35, 36, 400]) expect(dateOfDay(day)).toBe(dayDate(day));
  });

  it('names a day as the game does by its clock (fixes 2026-11-27 a)', () => {
    expect(gameDayLabel(1)).toBe('Day #1 · Fri 27 Nov');
    for (const day of [1, 2, 4, 5, 35, 36, 37, 400, 1000]) expect(gameDayLabel(day)).toBe(dayLabel(day));
  });

  it("reads the day from a post's data, and shows nothing for a post that carries none", () => {
    expect(splashDay(dailyCourse(4))).toBe('Day #4 · Mon 30 Nov');
    expect(splashDay(JSON.parse(JSON.stringify(dailyCourse(1))))).toBe('Day #1 · Fri 27 Nov');
    for (const none of [undefined, null, {}, 'x', { day: '4' }, { day: 0 }, { day: 1.5 }]) expect(splashDay(none)).toBeNull();
  });
});

/** A document of just what the splash's page touches (the tests run in Node, with no DOM). */
function fakeDoc() {
  interface El { id: string; textContent: string; hidden: boolean; className: string; children: El[]; listeners: ((e: unknown) => void)[]; addEventListener(type: string, fn: (e: unknown) => void): void; append(...els: El[]): void }
  const make = (id = ''): El => {
    const el: El = {
      id, hidden: false, className: '', children: [], listeners: [],
      get textContent() { return this.children.length ? this.children.map((c) => c.textContent).join('|') : text; },
      set textContent(v: string) { text = v; this.children = []; },
      addEventListener(_type, fn) { this.listeners.push(fn); },
      append(...els) { this.children.push(...els); },
    };
    let text = '';
    return el;
  };
  const els = new Map(['day', 'result', 'play-button', 'login', 'streak', 'board', 'board-head', 'board-rows', 'by'].map((id) => [id, make(id)]));
  for (const id of ['day', 'result', 'login', 'streak', 'board']) els.get(id)!.hidden = true; // as splash.html has them
  els.get('play-button')!.textContent = 'Play';
  return { els, doc: { getElementById: (id: string) => els.get(id) ?? null, createElement: () => make() } as unknown as Document };
}

const row = (rank: number, username: string, score: number, you = false, verified = false): BoardRow => ({ rank, username, title: `Title ${rank}`, score, ticks: 1000, verified, you });
const answers = (by: Record<string, unknown>, calls: string[] = []): typeof fetch =>
  ((url: string) => {
    calls.push(url);
    if (!(url in by)) return Promise.reject(new Error('down'));
    return Promise.resolve({ ok: true, json: () => Promise.resolve(by[url]) });
  }) as unknown as typeof fetch;

describe('the real splash (plan M8)', () => {
  const five: Board = { day: 4, of: 12, top: [row(1, 'ann', 19_000_000, false, true), row(2, 'bob', 5000), row(3, 'cy', 4000), row(4, 'dee', 3000), row(5, 'ed', 2000)], you: row(7, 'me', 900, true) };

  it("says the streak and the board's heading in the game's own words", () => {
    for (const s of [{ current: 0, best: 0, today: false }, { current: 1, best: 1, today: true }, { current: 3, best: 7, today: false }]) expect(streakLine(s)).toBe(streakSaid(s));
    const boards: Board[] = [five, { ...five, you: null }, { day: 4, of: 1, top: [row(1, 'ann', 5)], you: null }, { day: 4, of: 0, top: [], you: null }, { ...five, you: five.top[1]! }];
    for (const b of boards) expect(boardHead(b)).toBe(boardSaid(b).head);
  });

  it('is the plain splash with nothing answered: Play and nothing else', () => {
    expect(splashSaid({})).toEqual({ button: 'Play', login: '', result: '', streak: '', board: null });
    expect(splashSaid({ run: null, board: null, streak: null })).toEqual({ button: 'Play', login: '', result: '', streak: '', board: null });
    expect(splashSaid({ run: { state: 'unused' } }).button).toBe('Play');
  });

  it("shows the run's title and score and Practice once the day's run is spent", () => {
    expect(splashSaid({ run: { state: 'spent', score: 900 }, board: five })).toMatchObject({ button: 'Practice', result: 'Title 7 · 900 points' });
    // the board not answered (yet): the score alone
    expect(splashSaid({ run: { state: 'spent', score: 12345 } })).toMatchObject({ button: 'Practice', result: '12,345 points' });
    // a run of no points is on no board, so it has no title
    expect(splashSaid({ run: { state: 'spent', score: 0 }, board: { ...five, you: null } })).toMatchObject({ button: 'Practice', result: '0 points' });
    // spent with nothing kept
    expect(splashSaid({ run: { state: 'spent' } })).toMatchObject({ button: 'Practice', result: "today's run is played" });
  });

  it('shows the best three of the board, and the player\'s place in its heading', () => {
    expect(SPLASH_TOP).toBe(3);
    const said = splashSaid({ board: five }).board!;
    expect(said.head).toBe("today's board · you are 7 of 12");
    expect(said.lines).toEqual([
      { place: '1', name: 'ann', title: 'Title 1', points: '19,000,000', tick: '✓', you: false },
      { place: '2', name: 'bob', title: 'Title 2', points: '5,000', tick: '', you: false },
      { place: '3', name: 'cy', title: 'Title 3', points: '4,000', tick: '', you: false },
    ]);
    expect(splashSaid({ board: { ...five, top: [row(1, 'me', 9, true)], of: 1, you: row(1, 'me', 9, true) } }).board!.lines[0]!.you).toBe(true);
    expect(splashSaid({ board: { of: 0, top: [], you: null } }).board).toEqual({ head: "today's board · no runs on it yet", lines: [] });
    expect(splashSaid({ streak: { current: 3, best: 7, today: true } }).streak).toBe('streak · 3 days · best 7');
    expect(splashSaid({ streak: { current: 0, best: 2, today: false } }).streak).toBe('streak · 0 days · best 2');
    // a player who has never had a day is told nothing of a streak
    expect(splashSaid({ streak: { current: 0, best: 0, today: false } }).streak).toBe('');
  });

  it('reads what the three endpoints answer, and takes anything else as no answer', () => {
    expect(parseRun({ daily: dailyCourse(4), run: { state: 'spent', score: 5 } })).toEqual({ state: 'spent', score: 5 });
    expect(parseRun({ daily: dailyCourse(4), run: { state: 'unused' } })).toEqual({ state: 'unused' });
    expect(parseBoard({ board: five })).toEqual({ of: 12, top: five.top.map(({ ticks: _t, ...r }) => r), you: (({ ticks: _t, ...r }) => r)(five.you!) });
    expect(parseStreak({ streak: { current: 2, best: 4, today: true } })).toEqual({ current: 2, best: 4, today: true });
    for (const none of [undefined, null, 'x', {}, { run: null, board: null, streak: null }, { run: { state: 'won' }, board: { of: 1 }, streak: { current: -1, best: 1 } }, { board: { of: 1, top: [{ rank: 1 }] } }]) {
      expect(parseRun(none)).toBeNull();
      expect(parseBoard(none)).toBeNull();
      expect(parseStreak(none)).toBeNull();
    }
  });

  it("draws the day and Play at once from the post's data, asks the three endpoints together and fills the rest", async () => {
    const { els, doc } = fakeDoc();
    const calls: string[] = [];
    let opened = 0;
    const done = mountSplash(doc, { postData: dailyCourse(4), open: () => opened++, openBoard: () => {}, fetcher: answers({ '/api/day': { daily: dailyCourse(4), run: { state: 'spent', score: 900 } }, '/api/board': { board: five }, '/api/streak': { streak: { current: 3, best: 7, today: true } } }, calls) });
    // before any answer
    expect(els.get('day')).toMatchObject({ textContent: 'Day #4 · Mon 30 Nov', hidden: false });
    expect(els.get('play-button')!.textContent).toBe('Play');
    expect(els.get('by')!.textContent).toBe('by Function Bucket');
    expect(els.get('board')!.hidden && els.get('streak')!.hidden && els.get('result')!.hidden).toBe(true);
    expect(calls.sort()).toEqual(['/api/board', '/api/day', '/api/streak']);
    await done;
    expect(els.get('play-button')!.textContent).toBe('Practice');
    expect(els.get('result')).toMatchObject({ textContent: 'Title 7 · 900 points', hidden: false });
    expect(els.get('streak')).toMatchObject({ textContent: 'streak · 3 days · best 7', hidden: false });
    expect(els.get('board')!.hidden).toBe(false);
    expect(els.get('board-head')!.textContent).toBe("today's board · you are 7 of 12");
    expect(els.get('board-rows')!.children.map((r) => r.textContent)).toEqual(['1|ann|Title 1|19,000,000|✓', '2|bob|Title 2|5,000|', '3|cy|Title 3|4,000|']);
    els.get('play-button')!.listeners[0]!({});
    expect(opened).toBe(1);
  });

  it('stays the plain splash when the server answers nothing, an error, or too late', async () => {
    for (const fetcher of [
      answers({}),
      (() => Promise.resolve({ ok: false, json: () => Promise.resolve({}) })) as unknown as typeof fetch,
      ((_url: string, init: { signal: AbortSignal }) => new Promise((_res, rej) => init.signal.addEventListener('abort', () => rej(new Error('aborted'))))) as unknown as typeof fetch,
    ]) {
      const { els, doc } = fakeDoc();
      await mountSplash(doc, { postData: dailyCourse(1), open: () => {}, openBoard: () => {}, fetcher, patience: 20 });
      expect(els.get('day')!.textContent).toBe('Day #1 · Fri 27 Nov');
      expect(els.get('play-button')!.textContent).toBe('Play');
      expect(els.get('board')!.hidden && els.get('streak')!.hidden && els.get('result')!.hidden).toBe(true);
    }
  });

  it('shows a logged-out visitor Practice, the login line and the board, with no streak and no place (plan M14)', async () => {
    const { els, doc } = fakeDoc();
    await mountSplash(doc, { postData: dailyCourse(4), open: () => {}, openBoard: () => {}, fetcher: answers({ '/api/day': { daily: dailyCourse(4), run: { state: 'logged-out' } }, '/api/board': { board: { ...five, you: null } }, '/api/streak': { streak: null } }) });
    expect(els.get('play-button')!.textContent).toBe('Practice');
    expect(els.get('login')).toMatchObject({ textContent: "log in to play for today's board", hidden: false });
    expect(els.get('result')!.hidden && els.get('streak')!.hidden).toBe(true);
    expect(els.get('board-head')!.textContent).toBe("today's board · 12 runs");
  });

  it('says nothing of a login to a player who is logged in, or when nobody said (plan M14)', async () => {
    for (const run of [{ state: 'unused' }, { state: 'spent', score: 900 }, null]) {
      const { els, doc } = fakeDoc();
      await mountSplash(doc, { postData: dailyCourse(4), open: () => {}, openBoard: () => {}, fetcher: answers({ '/api/day': { daily: dailyCourse(4), run }, '/api/board': { board: five }, '/api/streak': { streak: null } }) });
      expect(els.get('login')!.hidden).toBe(true);
    }
    expect(splashSaid({ run: { state: 'logged-out' } })).toMatchObject({ button: 'Practice', login: LOGIN_LINE, result: '' });
    expect(parseRun({ run: { state: 'logged-out', score: 5 } })).toEqual({ state: 'logged-out' });
    expect(LOGIN_LINE).toBe(PRACTICE_SAID.offer); // the splash's words are the game's
  });

  it('imports nothing of Devvit or the game in its page and its words', () => {
    for (const file of ['reddit/app/src/shared/splash-view.ts', 'reddit/app/src/client/splash-page.ts', 'reddit/app/src/shared/board-view.ts', 'reddit/app/src/client/leaderboard-page.ts']) {
      const code = readFileSync(file, 'utf8');
      const imports = [...code.matchAll(/from '([^']+)'/g)].map((m) => m[1]);
      for (const from of imports) expect(from).toMatch(/^\.\.?\/(shared\/)?(day-label|splash-view|board-view)$/);
    }
  });
});
