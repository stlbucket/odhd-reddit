import { BOARD_FULL, type Board } from '../game/day-run';
import { type BoardLine, boardRows, boardSaid } from './played';

export interface BoardHost {
  isPaused(): boolean;
  togglePause(): void;
}

/** What the popup says while the board is asked for, and when none came. */
export const BOARD_SAID = { head: "today's board", asking: 'asking…', none: 'the board could not be read: try again in a moment' };

/** What the trophy button says of itself: with a day's board to show, and without (the website, owner 2026-11-27). */
export const TROPHY_TITLE = { on: `today's board: the day's best ${BOARD_FULL} runs`, off: "today's board: only where there is a daily game" };

/**
 * The board's lines made up to `n` places (owner 2026-11-27: the popup is always the same size): a place nobody has
 * yet is a row of its number and dashes, ahead of the player's own row below the best.
 */
export function boardFilled(lines: readonly BoardLine[], n = BOARD_FULL): { line: BoardLine; empty: boolean }[] {
  const best = lines.filter((l) => !l.below).map((line) => ({ line, empty: false }));
  for (let i = best.length; i < n; i++) best.push({ line: { place: String(i + 1), name: '—', title: '—', points: '—', tick: '', you: false, below: false }, empty: true });
  return [...best, ...lines.filter((l) => l.below).map((line) => ({ line, empty: false }))];
}

/**
 * THE DAY'S BOARD (owner 2026-11-27): the trophy button's popup where the host has a day (Reddit): the day's best ten
 * runs (`BOARD_FULL`), each with its place, name, title, points and a tick where the server replayed it, and the
 * player's own row under them when it is not among them: the rows the "you have played today's run" popup shows
 * (played.ts `boardSaid`, `boardRows`), only more of them, and always ten: a place nobody has is dashes (`boardFilled`),
 * while it is asked for too. It is asked for each time the popup opens. The game is held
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
      `<div class="box" role="dialog" aria-modal="true" aria-label="${BOARD_SAID.head}"><h2>${BOARD_SAID.head}</h2><p class="day"></p>` +
      '<div class="board"><p class="head" aria-live="polite"></p><div class="rows"></div></div>' +
      '<div class="btns"><button type="button" id="board-close">close</button></div></div>';
    doc.body.appendChild(this.pop);
    this.pop.addEventListener('click', (ev) => {
      const el = ev.target as HTMLElement;
      if (el === this.pop || el.id === 'board-close') this.close();
    });
  }

  get isOpen(): boolean {
    return !this.pop.hidden;
  }

  private readonly key = (ev: KeyboardEvent): void => {
    ev.stopImmediatePropagation(); // no command reaches the dog behind the popup
    if (ev.key === 'Escape') this.close();
  };

  /** `day`: the day's name (`Day #1 · Fri 27 Nov`). `board`: the day's best ten, as the host answers (host.ts `board`). */
  open(day: string | null, board: Promise<Board | null>): void {
    if (this.isOpen) return;
    const dayEl = this.pop.querySelector<HTMLElement>('.day')!;
    dayEl.textContent = day ?? '';
    dayEl.hidden = !day;
    const head = this.pop.querySelector<HTMLElement>('.head')!;
    const rows = this.pop.querySelector<HTMLElement>('.rows')!;
    head.textContent = BOARD_SAID.asking;
    const fill = (lines: readonly BoardLine[]): void => {
      const filled = boardFilled(lines);
      const els = boardRows(this.pop.ownerDocument, filled.map((f) => f.line));
      els.forEach((el, i) => el.classList.toggle('empty', filled[i]!.empty));
      rows.replaceChildren(...els);
    };
    fill([]);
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
      head.textContent = said.head;
      fill(said.lines);
      console.info(`[ui] today's board shown by the trophy button: ${b.of} on it`);
    });
  }

  close(): void {
    if (!this.isOpen) return;
    this.pop.hidden = true;
    this.asked++;
    window.removeEventListener('keydown', this.key, true);
    if (this.held && this.host.isPaused()) this.host.togglePause();
    this.held = false;
  }
}
