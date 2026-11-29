import { headTitle } from './popup-head';
import { BOARD_FULL, type Board } from '../game/day-run';
import { type BoardLine, boardRows, boardSaid, WATCH_SAID, watchAsked } from './played';

export interface BoardHost {
  isPaused(): boolean;
  togglePause(): void;
  /**
   * `watch` on a row (plan S2): fetch the run at `rank`, `name`'s, and play it as a replay. `go` is called once it is
   * fetched and before it plays: it closes the popup, and answers false when the popup was closed meanwhile, which
   * calls the watching off. Why it was not played, or null.
   */
  watch(rank: number, name: string, go: () => boolean): Promise<string | null>;
}

/** What the popup says while the board is asked for, and when none came. */
export const BOARD_SAID = { head: "today's board", asking: 'asking…', none: 'the board could not be read: try again in a moment' };

/** What the trophy button says of itself: with a day's board to show, and without (the website, owner 2026-11-27). */
export const TROPHY_TITLE = { on: `today's board: the day's best ${BOARD_FULL} runs`, off: "today's board: only where there is a daily game" };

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

/**
 * THE DAY'S BOARD (owner 2026-11-27): the trophy button's popup where the host has a day (Reddit): the day's best ten
 * runs (`BOARD_FULL`), each with its place, name, title, points and a tick where the server replayed it, and the
 * player's own row under them when it is not among them: the rows the "you have played today's run" popup shows
 * (played.ts `boardSaid`, `boardRows`), only more of them; the places nobody has yet are one line under them
 * (`boardOpen`). Each row has a `watch` button for its run once the player's own run of the day is played (plan S2,
 * owner 2026-11-28); until then a line says so. `close` is top right. It is asked for each time the popup opens. The game is held
 * while it is up. Where there is no day the button is off (app.ts `setDaily`).
 */
export class BoardUI {
  private readonly pop: HTMLElement;
  /** The popup paused the game, so closing it lets the game go on. */
  private held = false;
  /** Which opening a board was asked for: one that answers after the popup closed is dropped. */
  private asked = 0;

  constructor(
    doc: Document,
    private readonly host: BoardHost,
  ) {
    this.pop = doc.createElement('div');
    this.pop.id = 'board-pop';
    this.pop.hidden = true;
    this.pop.innerHTML =
      `<div class="box" role="dialog" aria-modal="true" aria-label="${BOARD_SAID.head}"><div class="head">${headTitle('board', BOARD_SAID.head)}<button type="button" class="x" id="board-close">close</button></div>` +
      '<div class="sub"><p class="day"></p><p class="where" aria-live="polite"></p></div>' +
      '<div class="board"><div class="rows"></div><p class="open"></p></div></div>';
    doc.body.appendChild(this.pop);
    this.pop.addEventListener('click', (ev) => {
      const el = ev.target as HTMLElement;
      if (el === this.pop || el.id === 'board-close') return this.close();
      const run = watchAsked(el);
      if (run) this.watch(run.rank, run.name);
    });
  }

  get isOpen(): boolean {
    return !this.pop.hidden;
  }

  private readonly key = (ev: KeyboardEvent): void => {
    ev.stopImmediatePropagation(); // no command reaches the dog behind the popup
    if (ev.key === 'Escape') this.close();
  };

  /** A row's `watch`: the popup says it is fetching, then closes for the replay, or says why there is none. */
  private watch(rank: number, name: string): void {
    const head = this.pop.querySelector<HTMLElement>('.where')!;
    const was = head.textContent;
    const asked = this.asked;
    const live = (): boolean => asked === this.asked && this.isOpen;
    const buttons = (off: boolean): void => this.pop.querySelectorAll<HTMLButtonElement>('button[data-run]').forEach((b) => (b.disabled = off));
    head.textContent = WATCH_SAID.asking;
    buttons(true);
    void this.host
      .watch(rank, name, () => {
        if (!live()) return false;
        this.close(true);
        return true;
      })
      .catch(() => WATCH_SAID.none)
      .then((no) => {
        if (!no || !live()) return;
        head.textContent = `${no} · ${was ?? ''}`.replace(/ · $/, '');
        buttons(false);
      });
  }

  /**
   * `day`: the day's name (`Day #1 · Fri 27 Nov`). `board`: the day's best ten, as the host answers (host.ts `board`).
   * `mayWatch`: the rows have their `watch` buttons; false while the player's own run of the day is still to play.
   */
  open(day: string | null, board: Promise<Board | null>, mayWatch = false): void {
    if (this.isOpen) return;
    const dayEl = this.pop.querySelector<HTMLElement>('.day')!;
    dayEl.textContent = day ?? '';
    dayEl.hidden = !day;
    const head = this.pop.querySelector<HTMLElement>('.where')!;
    const rows = this.pop.querySelector<HTMLElement>('.rows')!;
    const open = this.pop.querySelector<HTMLElement>('.open')!;
    head.textContent = BOARD_SAID.asking;
    const fill = (lines: readonly BoardLine[] | null): void => {
      rows.replaceChildren(...boardRows(this.pop.ownerDocument, lines ?? [], mayWatch));
      rows.hidden = !lines?.length;
      // nothing is said of the places until the board answers; nor, with runs on it, of why none can be watched yet
      open.textContent = lines ? [boardOpen(lines), !mayWatch && lines.length ? WATCH_SAID.first : ''].filter(Boolean).join(' ') : '';
    };
    fill(null);
    this.held = !this.host.isPaused();
    if (this.held) this.host.togglePause(); // the game is held while the popup is up
    this.pop.hidden = false;
    window.addEventListener('keydown', this.key, true);
    this.pop.querySelector<HTMLButtonElement>('#board-close')?.focus();
    const asked = ++this.asked;
    void board.catch(() => null).then((b) => {
      if (asked !== this.asked || !this.isOpen) return;
      if (!b) {
        head.textContent = BOARD_SAID.none;
        return;
      }
      const said = boardSaid(b);
      head.textContent = boardWhere(said.head);
      fill(said.lines);
      console.info(`[ui] today's board shown by the trophy button: ${b.of} on it`);
    });
  }

  /** `playing`: a run is about to be watched, which sees to the pause itself. */
  close(playing = false): void {
    if (!this.isOpen) return;
    this.pop.hidden = true;
    this.asked++;
    window.removeEventListener('keydown', this.key, true);
    if (this.held && !playing && this.host.isPaused()) this.host.togglePause();
    this.held = false;
  }
}
