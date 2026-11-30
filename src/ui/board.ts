import { headTitle } from './popup-head';
import { BOARD_FULL, type Board, type LibraryBoard } from '../game/day-run';
import type { KV } from './records';
import { type BoardLine, boardRows, boardSaid, WATCH_SAID, watchAsked } from './played';

export interface BoardHost {
  isPaused(): boolean;
  togglePause(): void;
}

/**
 * One board of the trophy button's popup (owner 2026-11-29): the day's, or a library game's all-time one (plan M21).
 * `name`: what it is called over its rows (`today's board`, the game's title). `when`: the line under that (the day's
 * name, `all time`). `board`: asked for the first time the board is shown in an opening. `mayWatch`: its rows have
 * their `watch` buttons, and `first` is said where they have not (the day's, while the player's own run is to play).
 * `watch` (plan S2): fetch the run at `rank`, `name`'s, and play it as a replay; `go` is called once it is fetched and
 * before it plays: it closes the popup, and answers false when the popup has moved on meanwhile, which calls the
 * watching off. Why it was not played, or null.
 */
export interface BoardSlide {
  name: string;
  when: string;
  board(): Promise<Board | LibraryBoard | null>;
  mayWatch: boolean;
  first?: string;
  /**
   * The button under the board (owner 2026-11-29): `play`, which begins this board's scored run of the day, or
   * `already played today`, which does nothing. `said`: its word. `off`: it cannot be pressed, and `title` says why.
   * `go`: the popup has closed for the game to begin. None: the board has no button.
   */
  play?: { said: string; title: string; off: boolean; go(): void };
  watch(rank: number, name: string, go: () => boolean): Promise<string | null>;
}

/** What the popup says while the board is asked for, and when none came. */
export const BOARD_SAID = { head: "today's board", asking: 'asking…', none: 'the board could not be read: try again in a moment' };

/** What the trophy button says of itself: with a day's board to show, and without (the website, owner 2026-11-27). */
export const TROPHY_TITLE = { on: `Leader Boards: the day's best ${BOARD_FULL} runs, and each library game's`, off: 'Leader Boards: only where there is a daily game' };

/**
 * The places of the board's `n` that nobody has yet, in one line under the rows (owner 2026-11-28; until then each was
 * a row of dashes): `Places 3 to 10 are still open today.` Nothing when the board is full. `today` false: a board
 * that is not a day's (a library game's, plan M21) leaves the day out.
 */
export function boardOpen(lines: readonly BoardLine[], n = BOARD_FULL, today = true): string {
  const taken = lines.filter((l) => !l.below).length;
  const when = today ? ' today' : '';
  if (taken >= n) return '';
  if (taken === 0) return `All ${n} places are open${when}.`;
  return taken === n - 1 ? `Place ${n} is still open${when}.` : `Places ${taken + 1} to ${n} are still open${when}.`;
}

/** The board's heading without the popup's own name, which its title already says: `you are 2 of 2`. */
export const boardWhere = (head: string): string => head.replace(/^today's board · /, '');

/** The popup's own words: its name, a library game's `when`, the switch, the arrows. */
export const BOARDS_SAID = {
  head: 'Leader Boards',
  allTime: 'all time',
  play: 'play',
  playDay: "play today's run: your one scored run of the day",
  playGame: 'play this course: your one scored run on it today, and its score replaces the one that stands',
  played: 'already played today',
  playedTitle: 'your scored run on this board is played for today: it comes back tomorrow',
  dayFirst: "play today's run first",
  practice: 'practice',
  practiceTitle: 'play this course as practice: you are not logged in',
  turn: 'rotate',
  turnTitle: 'on: the next board every 8 seconds. off: this board stays up',
  prev: 'the board before',
  next: 'the next board',
};

/** How long a board is up before the next takes its place, while the popup rotates. */
export const BOARD_TURN_MS = 8000;
/** Where the popup keeps whether it rotates, on the device: `0` is stable. Nothing kept: it rotates. */
export const BOARD_TURN_KEY = 'odhd.boards.turn.v1';

/** The board `by` on from `at`, of `count`, going round at either end. */
export const turned = (at: number, by: number, count: number): number => (count > 0 ? (((at + by) % count) + count) % count : 0);

/** How many background colours the library games' boards go through (game.css `#board-pop .box[data-tint]`). */
export const BOARD_TINTS = 5;
/**
 * The background a board has (owner 2026-11-29): each its own as they go round, so a turn is seen. 0, the popups' own
 * dark sheet, is the day's alone; a library game's is one of `BOARD_TINTS`, in order, the first again after the last.
 */
export const boardTint = (at: number): number => (at <= 0 ? 0 : 1 + ((at - 1) % BOARD_TINTS));

/**
 * What a drag across the popup asks for: 1 the next board (a swipe to the left), -1 the one before, 0 nothing (too
 * short, or more up and down than across: that is the popup being scrolled).
 */
export function swipeOf(dx: number, dy: number): -1 | 0 | 1 {
  if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.5) return 0;
  return dx < 0 ? 1 : -1;
}

/**
 * A board's lines as its `n` slots (owner 2026-11-29): the best runs in their places, then a line for every place
 * nobody has yet (`open`: its place and nothing else), then the player's own row where it is below them. So a board
 * is as tall with one run on it as with ten.
 */
export function boardSlots(lines: readonly BoardLine[], n = BOARD_FULL): (BoardLine & { open?: true })[] {
  const top = lines.filter((l) => !l.below);
  const open = Array.from({ length: Math.max(0, n - top.length) }, (_, i): BoardLine & { open: true } => ({ place: String(top.length + i + 1), name: '', title: '', points: '', tick: '', you: false, below: false, open: true }));
  return [...top, ...open, ...lines.filter((l) => l.below)];
}

/**
 * THE BOARDS (owner 2026-11-27, the day's board; 2026-11-29, a carousel called `Leader Boards`): the trophy button's popup where the host has
 * a day (Reddit). It shows one board at a time: the day's best ten runs first (`BOARD_FULL`), then the all-time board
 * of each library game the host has one for (plan M21), going round. Every board is ten slots, each with its place,
 * and a run's name, title, points and a tick where the server replayed it, or nothing where nobody has the place yet;
 * the player's own row is under them when it is not among them. The popup has one height whatever is on a board,
 * and its foot is always in sight: the board between scrolls when it needs more room (game.css). The rows are the ones the "you have played today's run" popup shows (played.ts `boardSaid`, `boardRows`).
 *
 * It rotates: the next board every 8 seconds (`BOARD_TURN_MS`), unless its `rotate` switch is off, which is kept on
 * the device (`BOARD_TURN_KEY`). The arrows beside the board's name, the left and right arrow keys and a swipe across
 * the popup go to the next board or the one before, and the 8 seconds begin again. Nothing rotates while a run is
 * being fetched or the page is hidden. A board turned to slides in from its side and fades up, a fifth of a second
 * (owner 2026-11-29), and not at all for a player who has asked for less motion. Each board has a background colour
 * of its own (`boardTint`): the day's is the popups' dark sheet, a library game's one of five dark tints in turn.
 *
 * Each row has a `watch` button for its run (plan S2, owner 2026-11-28): on the day's board once the player's own run
 * of the day is played, and until then a line says so. Under each board is its button (owner 2026-11-29): `play`,
 * which closes the popup and begins that board's scored run of the day, or `already played today`, greyed. `close` is top right. A board is asked for the first time it
 * is shown, each time the popup opens. The game is held while it is up. Where there is no day the button is off
 * (app.ts `setDaily`).
 */
export class BoardUI {
  private readonly pop: HTMLElement;
  /** The popup paused the game, so closing it lets the game go on. */
  private held = false;
  /** Which showing of a board is up: an answer for one that is no longer up is dropped. A close and a turn both move it on. */
  private asked = 0;
  private slides: BoardSlide[] = [];
  /** The boards as they were answered in this opening, by slide. */
  private answers: (Promise<Board | LibraryBoard | null> | undefined)[] = [];
  private at = 0;
  private rotating = true;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** A run is being fetched to watch: the board stays up. */
  private fetching = false;
  /** Where a press on the popup began, for a swipe. */
  private down: { x: number; y: number } | null = null;

  constructor(
    private readonly doc: Document,
    private readonly host: BoardHost,
    private readonly kv: KV | null = null,
  ) {
    try {
      this.rotating = kv?.getItem(BOARD_TURN_KEY) !== '0';
    } catch {
      /* storage refused: it rotates */
    }
    this.pop = doc.createElement('div');
    this.pop.id = 'board-pop';
    this.pop.hidden = true;
    this.pop.innerHTML =
      `<div class="box" role="dialog" aria-modal="true" aria-label="${BOARDS_SAID.head}"><div class="head">${headTitle('board', BOARDS_SAID.head)}<button type="button" class="x" id="board-close">close</button></div>` +
      `<div class="nav"><button type="button" data-turn="-1" title="${BOARDS_SAID.prev}" aria-label="${BOARDS_SAID.prev}">‹</button><div class="what"><h3 class="name"></h3></div><button type="button" data-turn="1" title="${BOARDS_SAID.next}" aria-label="${BOARDS_SAID.next}">›</button></div>` +
      '<div class="sub"><p class="day"></p><p class="where" aria-live="polite"></p></div>' +
      '<div class="board"><div class="rows"></div><p class="open"></p></div>' +
      `<div class="foot"><button type="button" id="board-play"></button><label class="turn" title="${BOARDS_SAID.turnTitle}"><input type="checkbox" role="switch" id="board-turn"><span>${BOARDS_SAID.turn}</span></label></div></div>`;
    doc.body.appendChild(this.pop);
    this.pop.addEventListener('click', (ev) => {
      const el = ev.target as HTMLElement;
      if (el === this.pop || el.id === 'board-close') return this.close();
      if (el.id === 'board-play') {
        const play = this.slides[this.at]?.play;
        if (!play || play.off) return;
        this.close(true); // a game begins, which sees to the pause itself
        return play.go();
      }
      const by = Number(el.closest?.<HTMLElement>('button[data-turn]')?.dataset.turn);
      if (by) return this.turn(by);
      const run = watchAsked(el);
      if (run) this.watch(run.rank, run.name);
    });
    this.pop.addEventListener('change', (ev) => {
      const el = ev.target as HTMLInputElement;
      if (el.id === 'board-turn') this.setRotating(el.checked);
    });
    this.pop.addEventListener('pointerdown', (ev) => (this.down = { x: ev.clientX, y: ev.clientY }));
    this.pop.addEventListener('pointercancel', () => (this.down = null));
    this.pop.addEventListener('pointerup', (ev) => {
      const from = this.down;
      this.down = null;
      const by = from ? swipeOf(ev.clientX - from.x, ev.clientY - from.y) : 0;
      if (by) this.turn(by);
    });
    doc.addEventListener('visibilitychange', () => this.wind());
  }

  get isOpen(): boolean {
    return !this.pop.hidden;
  }

  /** Which board is up, from 0, and of how many. */
  get showing(): { at: number; of: number } {
    return { at: this.at, of: this.slides.length };
  }

  private readonly key = (ev: KeyboardEvent): void => {
    ev.stopImmediatePropagation(); // no command reaches the dog behind the popup
    if (ev.key === 'Escape') this.close();
    else if (ev.key === 'ArrowLeft') this.turn(-1);
    else if (ev.key === 'ArrowRight') this.turn(1);
  };

  /** The switch: it rotates, or the board that is up stays up. Kept on the device. */
  setRotating(on: boolean): void {
    this.rotating = on;
    try {
      this.kv?.setItem(BOARD_TURN_KEY, on ? '1' : '0');
    } catch {
      /* storage refused: for this page load only */
    }
    this.wind();
    console.info(`[ui] boards: ${on ? 'rotating' : 'stable'}`);
  }

  /** Begin the 8 seconds again, or stop them: nothing turns while it is closed, stable, alone, fetching a run or hidden. */
  private wind(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    if (!this.isOpen || !this.rotating || this.slides.length < 2 || this.fetching || this.doc.visibilityState === 'hidden') return;
    this.timer = setTimeout(() => this.turn(1), BOARD_TURN_MS);
  }

  /** The next board (`by` 1) or the one before (-1): an arrow, a key, a swipe, or the 8 seconds. */
  turn(by: number): void {
    if (!this.isOpen || this.slides.length < 2 || this.fetching) return;
    this.at = turned(this.at, by, this.slides.length);
    this.show(by);
  }

  /** A row's `watch`: the popup says it is fetching, then closes for the replay, or says why there is none. */
  private watch(rank: number, name: string): void {
    const slide = this.slides[this.at];
    if (!slide || this.fetching) return;
    const head = this.pop.querySelector<HTMLElement>('.where')!;
    const was = head.textContent;
    const asked = this.asked;
    const live = (): boolean => asked === this.asked && this.isOpen;
    const buttons = (off: boolean): void => this.pop.querySelectorAll<HTMLButtonElement>('button[data-run]').forEach((b) => (b.disabled = off));
    head.textContent = WATCH_SAID.asking;
    buttons(true);
    this.fetching = true;
    this.wind();
    void slide
      .watch(rank, name, () => {
        if (!live()) return false;
        this.close(true);
        return true;
      })
      .catch(() => WATCH_SAID.none)
      .then((no) => {
        if (asked === this.asked) this.fetching = false;
        if (!no || !live()) return;
        head.textContent = `${no} · ${was ?? ''}`.replace(/ · $/, '');
        buttons(false);
        this.wind();
      });
  }

  /**
   * Draw the board that is up: its name and its ten slots at once, its runs when they are answered. `by`: it was
   * turned to, and comes in from the side it was turned from (game.css `board-in`): the next from the right, the one
   * before from the left. 0: it is the first of an opening, and is simply there.
   */
  private show(by = 0): void {
    const slide = this.slides[this.at];
    if (!slide) return;
    const box = this.pop.querySelector<HTMLElement>('.box')!;
    box.dataset.tint = String(boardTint(this.at));
    box.classList.remove('from-next', 'from-prev');
    if (by) {
      void box.offsetWidth; // the animation begins again, though the class is the one it had
      box.classList.add(by > 0 ? 'from-next' : 'from-prev');
    }
    const q = <T extends HTMLElement>(sel: string): T => this.pop.querySelector<T>(sel)!;
    const many = this.slides.length > 1;
    q('.name').textContent = slide.name;
    for (const b of this.pop.querySelectorAll<HTMLElement>('button[data-turn], label.turn')) b.hidden = !many;
    q<HTMLInputElement>('#board-turn').checked = this.rotating;
    q('.day').textContent = slide.when;
    const play = q<HTMLButtonElement>('#board-play');
    play.hidden = !slide.play;
    play.textContent = slide.play?.said ?? '';
    play.title = slide.play?.title ?? '';
    play.disabled = !!slide.play?.off;
    play.classList.toggle('go', !!slide.play && !slide.play.off);
    const head = q('.where');
    const rows = q('.rows');
    const open = q('.open');
    head.textContent = BOARD_SAID.asking;
    const fill = (lines: readonly BoardLine[]): void => {
      const slots = boardSlots(lines);
      const made = boardRows(this.doc, slots, slide.mayWatch);
      made.forEach((row, i) => {
        if (!slots[i]!.open) return;
        row.classList.add('none');
        row.querySelector('button')?.remove(); // nobody's run to watch
      });
      rows.replaceChildren(...made);
      // with runs on it, why none can be watched yet
      open.textContent = !slide.mayWatch && lines.length ? (slide.first ?? '') : '';
    };
    fill([]);
    const asked = ++this.asked;
    this.fetching = false;
    this.wind();
    const answer = (this.answers[this.at] ??= slide.board().catch(() => null));
    void answer.then((b) => {
      if (asked !== this.asked || !this.isOpen) return;
      if (!b) {
        head.textContent = BOARD_SAID.none;
        return;
      }
      const said = boardSaid(b);
      head.textContent = boardWhere(said.head);
      fill(said.lines);
      console.info(`[ui] boards: ${slide.name} shown by the trophy button: ${b.of} on it`);
    });
  }

  /**
   * `slides`: the boards known as it opens, the day's first. `more`: those that follow once they are known (the
   * library games', which the host is asked for): the arrows and the switch come up with them.
   */
  open(slides: readonly BoardSlide[], more?: Promise<readonly BoardSlide[]>): void {
    if (this.isOpen || !slides.length) return;
    this.slides = [...slides];
    this.answers = [];
    this.at = 0;
    this.held = !this.host.isPaused();
    if (this.held) this.host.togglePause(); // the game is held while the popup is up
    this.pop.hidden = false;
    window.addEventListener('keydown', this.key, true);
    this.pop.querySelector<HTMLButtonElement>('#board-close')?.focus();
    this.show();
    const opened = this.slides;
    void more?.catch(() => []).then((rest) => {
      if (!this.isOpen || this.slides !== opened || !rest.length) return;
      opened.push(...rest);
      for (const b of this.pop.querySelectorAll<HTMLElement>('button[data-turn], label.turn')) b.hidden = false;
      this.wind();
    });
  }

  /** `playing`: a run is about to be watched, which sees to the pause itself. */
  close(playing = false): void {
    if (!this.isOpen) return;
    this.pop.hidden = true;
    this.asked++;
    this.fetching = false;
    this.wind();
    window.removeEventListener('keydown', this.key, true);
    if (this.held && !playing && this.host.isPaused()) this.host.togglePause();
    this.held = false;
  }
}
