import type { Board, BoardRow, LibraryBoard, Streak } from '../game/day-run';
import { PRACTICE_SAID } from './practice';

export interface PlayedHost {
  /** `free play`: the game behind the popup goes on. */
  play(): void;
  /** `log in to play for today's board`, on a practice run's result (plan M14): the host's own login. */
  logIn(): void;
}

/** One line of the board, as the popup writes it. */
export interface BoardLine {
  place: string;
  name: string;
  title: string;
  points: string;
  /** A tick: the server replayed this run. */
  tick: string;
  you: boolean;
  /** The player's own row, set under the best ones because it is not among them. */
  below: boolean;
}

/**
 * What the popup says of the day's board (plan M6): a heading with the player's place, and the best runs, each with
 * its place, name, title, points and a tick where the server replayed it; the player's own row is added below when it
 * is not among them. A player with no place (a run of no points, or not on the board) is told nothing of one.
 * `name`: the board's own, where it is not the day's (a library game's, plan M21: library.ts).
 */
export function boardSaid(board: Board | LibraryBoard, name = "today's board"): { head: string; lines: BoardLine[] } {
  const line = (r: BoardRow, below: boolean): BoardLine => ({ place: String(r.rank), name: r.username, title: r.title, points: r.score.toLocaleString('en-US'), tick: r.verified ? '✓' : '', you: r.you, below });
  const lines = board.top.map((r) => line(r, false));
  if (board.you && !board.top.some((r) => r.you)) lines.push(line(board.you, true));
  const head = board.you ? `${name} · you are ${board.you.rank} of ${board.of}` : board.of > 0 ? `${name} · ${board.of} ${board.of === 1 ? 'run' : 'runs'}` : `${name} · no runs on it yet`;
  return { head, lines };
}

/** What a board says of watching one of its runs (plan S2, owner 2026-11-28): the trophy button's popup and a library game's board. */
export const WATCH_SAID = {
  watch: 'watch',
  title: 'watch this run as it went',
  asking: 'fetching the run…',
  none: 'that run could not be fetched: the board may have changed',
  first: "play today's run first: then every run on the board can be watched",
};

/**
 * The run a `watch` button of a board's row stands for: its place and its player's name, as the row says them.
 * null: the press was not on one.
 */
export function watchAsked(target: EventTarget | null): { rank: number; name: string } | null {
  const b = (target as HTMLElement | null)?.closest?.<HTMLElement>('button[data-run]');
  const rank = Number(b?.dataset.run);
  return b && Number.isInteger(rank) && rank >= 1 ? { rank, name: b.dataset.name ?? '' } : null;
}

/**
 * The board's lines as the rows of a popup (game.css `.board .rows`): this popup's, and the trophy button's (board.ts).
 * `watch`: each row ends in a `watch` button for its run (`watchAsked` reads a press on one).
 */
export function boardRows(doc: Document, lines: readonly BoardLine[], watch = false): HTMLElement[] {
  return lines.map((l) => {
    const row = doc.createElement('div');
    row.className = `row${l.you ? ' you' : ''}${l.below ? ' below' : ''}${watch ? ' w' : ''}`;
    for (const [cls, text] of [['place', l.place], ['name', l.name], ['rank', l.title], ['points', l.points], ['tick', l.tick]] as const) {
      const cell = doc.createElement('span');
      cell.className = cls;
      cell.textContent = text;
      if (cls === 'name') cell.title = text;
      if (cls === 'tick' && text) cell.title = 'replayed by the server';
      row.appendChild(cell);
    }
    if (watch) {
      const b = doc.createElement('button');
      b.type = 'button';
      b.dataset.run = l.place;
      b.dataset.name = l.name;
      b.title = WATCH_SAID.title;
      b.textContent = WATCH_SAID.watch;
      row.appendChild(b);
    }
    return row;
  });
}

/**
 * The board's heading in the played popup (owner 2026-11-28): `today's board` as a label at the start of the line and
 * the rest, the player's place, at its end (game.css `.board p.head`). The words are `boardSaid`'s.
 */
export function headInto(el: HTMLElement, head: string): void {
  const [name, ...rest] = head.split(' · ');
  const label = el.ownerDocument.createElement('span');
  label.className = 'label';
  label.textContent = name ?? '';
  const where = el.ownerDocument.createElement('span');
  where.textContent = rest.join(' · ');
  el.replaceChildren(label, where);
}

/**
 * What the popup says of the player's streak (plan M11; owner 2026-11-27): `streak · 3 days · best 7`. The days in a
 * row whose run was on the day's board, and the longest there has been.
 */
export function streakSaid(streak: Streak): string {
  return `streak · ${streak.current} ${streak.current === 1 ? 'day' : 'days'} · best ${streak.best}`;
}

/**
 * What the popup says of the day's run: the title it earned and its score, or that nothing of it was kept. `bust`: the
 * run was a bust and this is its cause in one line (plan M7; result.ts `bustCause`): the title is BUST, the cause under it.
 */
export function playedResult(title: string, score: number | undefined, bust?: string): { title: string; score: string; cause: string } {
  if (score === undefined) return { title: '', score: 'no score was kept for it', cause: '' };
  return { title: bust ? 'BUST' : title, score: `${score.toLocaleString('en-US')} points`, cause: bust ?? '' };
}

const HEAD = "You Have Played Today's Run";
const NOTE = "You are now entering free play: play as much as you like, it does not change today's score.";
const OK = 'free play';

/**
 * The day's run is played (owner 2026-11-27; host.ts `dayFirst` and `dayRun`): the player is told the title and the
 * score of that run, and that what follows is free play. Twice it is said: the moment the day's run finishes (app.ts
 * `frame`), and once per page load to a player who opens the day's game again (app.ts `startMode`), where the page
 * holds the game while it is up, as it does for `ready?` (ready.ts). Under the score it shows the day's board where
 * the host has one (plan M6; `boardSaid`).
 *
 * A visitor who is not logged in (plan M14; `openPractice`) gets the same popup of a run on the day's course, as a
 * practice run: its title and score, the day's best runs with no row of their own, no streak, that it is not on the
 * board, and `log in to play for today's board` (practice.ts has the words).
 */
export class PlayedUI {
  private readonly pop: HTMLElement;

  constructor(
    doc: Document,
    private readonly host: PlayedHost,
  ) {
    this.pop = doc.createElement('div');
    this.pop.id = 'played-pop';
    this.pop.hidden = true;
    this.pop.innerHTML =
      `<div class="box" role="dialog" aria-modal="true" aria-label="${HEAD}"><h2>${HEAD}</h2>` +
      '<p class="day"></p><p class="title"></p><p class="cause" hidden></p><p class="score"></p><p class="streak" hidden></p>' +
      '<div class="board" hidden><p class="head"></p><div class="rows"></div></div>' +
      `<p class="note">${NOTE}</p>` +
      `<div class="btns"><button type="button" id="played-login" hidden>${PRACTICE_SAID.offer}</button><button type="button" id="played-ok" class="go">${OK}</button></div></div>`;
    doc.body.appendChild(this.pop);
    this.pop.querySelector('#played-ok')!.addEventListener('click', () => {
      this.close();
      this.host.play();
    });
    this.pop.querySelector('#played-login')!.addEventListener('click', () => {
      console.info('[ui] practice run: log in asked');
      this.host.logIn(); // the popup stays: a login that is given up leaves the result where it was
    });
  }

  /** The popup's words: the day's run's, or a practice run's (plan M14). */
  private dress(practice: boolean): void {
    const box = this.pop.querySelector<HTMLElement>('.box')!;
    const head = practice ? PRACTICE_SAID.resultHead : HEAD;
    box.setAttribute('aria-label', head);
    box.querySelector('h2')!.textContent = head;
    box.querySelector('.note')!.textContent = practice ? PRACTICE_SAID.resultWhy : NOTE;
    box.querySelector('#played-ok')!.textContent = practice ? PRACTICE_SAID.resultOk : OK;
    box.querySelector<HTMLElement>('#played-login')!.hidden = !practice;
  }

  private readonly key = (ev: KeyboardEvent): void => {
    ev.stopImmediatePropagation(); // no key reaches the game behind the popup
  };

  get isOpen(): boolean {
    return !this.pop.hidden;
  }

  /** Which opening of the popup a board was asked for: one that answers after the popup closed is dropped. */
  private asked = 0;

  /** The day's board under the score: nothing until it answers, and nothing at all where there is none. */
  private showBoard(board: Promise<Board | null> | undefined): void {
    const box = this.pop.querySelector<HTMLElement>('.board')!;
    box.hidden = true;
    const asked = ++this.asked;
    if (!board) return;
    void board.then(
      (b) => {
        if (!b || asked !== this.asked || !this.isOpen) return;
        const said = boardSaid(b);
        headInto(box.querySelector<HTMLElement>('.head')!, said.head);
        const rows = box.querySelector<HTMLElement>('.rows')!;
        rows.textContent = '';
        rows.append(...boardRows(this.pop.ownerDocument, said.lines));
        rows.hidden = said.lines.length === 0;
        box.hidden = false;
        console.info(`[ui] today's board shown: ${b.of} on it`);
      },
      () => {},
    );
  }

  /** The player's streak under the score (plan M11): nothing until it answers, and nothing at all where there is none. */
  private showStreak(streak: Promise<Streak | null> | undefined): void {
    const line = this.pop.querySelector<HTMLElement>('.streak')!;
    line.hidden = true;
    const asked = this.asked; // `showBoard` has just counted this opening
    if (!streak) return;
    void streak.then(
      (s) => {
        if (!s || asked !== this.asked || !this.isOpen) return;
        line.textContent = streakSaid(s);
        line.hidden = false;
        console.info(`[ui] streak shown: ${s.current} in a row, best ${s.best}`);
      },
      () => {},
    );
  }

  /**
   * `day`: the day's name (`Day #1 · Fri 27 Nov`). `title`: what `score` earned on the day's course. No `score`: the
   * run was closed with nothing kept. `board`: the day's board (host.ts `board`), shown under the score when it answers.
   * `streak`: the player's streak (host.ts `streak`), one line under the score when it answers. `bust`: the run just
   * finished was a bust, and this is its cause (`playedResult`).
   */
  open(day: string | null, title: string, score: number | undefined, board?: Promise<Board | null>, streak?: Promise<Streak | null>, bust?: string): void {
    if (this.isOpen) return;
    this.dress(false);
    this.show(day, title, score, board, streak, bust);
    console.info("[ui] today's run is played: free play told");
  }

  /**
   * A run on the day's course by a visitor who is not logged in (plan M14): what it came to, as practice, the day's
   * best runs, and the login. No streak: they have none.
   */
  openPractice(day: string | null, title: string, score: number, board?: Promise<Board | null>, bust?: string): void {
    if (this.isOpen) return;
    this.dress(true);
    this.show(day, title, score, board, undefined, bust);
    console.info('[ui] practice run told: not on the board, log in offered');
  }

  private show(day: string | null, title: string, score: number | undefined, board?: Promise<Board | null>, streak?: Promise<Streak | null>, bust?: string): void {
    const said = playedResult(title, score, bust);
    const set = (cls: string, text: string): void => {
      const el = this.pop.querySelector<HTMLElement>(`.${cls}`)!;
      el.textContent = text;
      el.hidden = !text;
    };
    set('day', day ?? '');
    set('title', said.title);
    set('cause', said.cause);
    set('score', said.score);
    if (score !== undefined) {
      // the points big and the word after them small (game.css `#played-pop p.score b`)
      const points = this.pop.ownerDocument.createElement('b');
      points.textContent = said.score.replace(/ points$/, '');
      this.pop.querySelector<HTMLElement>('.score')!.replaceChildren(points, 'points');
    }
    this.pop.hidden = false;
    this.showBoard(board);
    this.showStreak(streak);
    window.addEventListener('keydown', this.key, true);
    this.pop.querySelector<HTMLButtonElement>('#played-ok')?.focus();
  }

  close(): void {
    if (!this.isOpen) return;
    this.pop.hidden = true;
    window.removeEventListener('keydown', this.key, true);
  }
}
