import { headTitle } from './popup-head';
import { lengthOf, type ListedRecording } from '../game/recording';
import { esc } from './format';

/**
 * THE TUTORIALS (owner 2026-11-29): the tutorials button's popup, beside the library's. It lists every recorded game
 * the list calls a tutorial (src/game/recordings/index.json, difficulty `tutorial`; replay.ts `tutorials`), which the
 * library does not show, each with one button, `start tutorial`: the recorded game played as a tutorial, stopping at
 * each command for the player to press it, as the first visit's is. The game is held while the popup is up.
 *
 * A tutorial played to its end opens the popup again, 1.5 s after its score has been counted up (`TUTORIALS_AFTER_MS`).
 * Once the first visit's tutorial has been played to its end the page opens it as a tour (`TOUR_SAID`; until
 * 2026-11-29 the library's): a note over the list says the tutorials are always here. `gated`: the button is held
 * back until the day's run is played (day-gate.ts), which the note then says.
 */
export const TUTORIALS_SAID = {
  head: 'tutorials',
  why: 'Each one plays a short game and stops at every command for you to press it.',
  start: 'start tutorial',
  startWhy: 'the recorded game, stopping at each command for you to press it',
  none: 'no tutorials for this page',
} as const;

export const TOUR_SAID = {
  head: 'the tutorials are always here',
  why: 'Play any of them again with the tutorials button, beside the library, any time.',
  gated: "The tutorials button, beside the library, opens them again once today's run is played.",
} as const;
export type Tour = 'open' | 'gated';

/** A tutorial played to its end: this long after its score has been counted up on the end overlay, the popup opens again (owner 2026-11-29; app.ts `lessonScored`). */
export const TUTORIALS_AFTER_MS = 1500;

/** A tutorial's line under its name: how long it is. */
export const lessonSaid = (r: ListedRecording): string => lengthOf(r.log.ticks);

/** The list itself, a row a tutorial with its `start tutorial`: this popup's, and the library's `tutorials` tab's (library.ts). `off`: none can be started. */
export const lessonsHtml = (games: readonly ListedRecording[], off = false): string =>
  `<div class="lessons">${
    games.length
      ? games.map((r) => `<div class="lesson"><h3>${esc(r.title)}<small>${esc(lessonSaid(r))}</small></h3><button type="button" class="go" data-lesson="${esc(r.id)}" title="${TUTORIALS_SAID.startWhy}"${off ? ' disabled' : ''}>${TUTORIALS_SAID.start}</button></div>`).join('')
      : `<p class="none">${TUTORIALS_SAID.none}</p>`
  }</div>`;

export interface TutorialsHost {
  isPaused(): boolean;
  togglePause(): void;
  /** `start tutorial`: play this recorded game as a tutorial. */
  start(game: ListedRecording): void;
  /** The popup was closed with no tutorial begun (owner 2026-11-29): where the day's run is still to play, the page asks for it (app.ts `tutorialsClosed`). */
  closed?(): void;
}

export class TutorialsUI {
  private readonly pop: HTMLElement;
  private games: readonly ListedRecording[] = [];
  /** The popup paused the game, so closing it lets the game go on. */
  private held = false;

  constructor(
    doc: Document,
    private readonly host: TutorialsHost,
  ) {
    this.pop = doc.createElement('div');
    this.pop.id = 'tutorials-pop';
    this.pop.hidden = true;
    doc.body.appendChild(this.pop);
    this.pop.addEventListener('click', (ev) => {
      const el = ev.target as HTMLElement;
      if (el === this.pop || el.id === 'tutorials-close') return this.close();
      const id = el.closest<HTMLElement>('button[data-lesson]')?.dataset.lesson;
      const game = id === undefined ? undefined : this.games.find((g) => g.id === id);
      if (!game) return;
      this.close(true);
      this.host.start(game);
    });
  }

  get isOpen(): boolean {
    return !this.pop.hidden;
  }

  private readonly key = (ev: KeyboardEvent): void => {
    ev.stopImmediatePropagation(); // no command reaches the dog behind the popup
    if (ev.key === 'Escape') this.close();
  };

  /** `tour`: opened by the page after the first visit's tutorial, to say where the tutorials are kept (`TOUR_SAID`). */
  open(games: readonly ListedRecording[], tour: Tour | null = null): void {
    this.games = games;
    this.pop.innerHTML =
      `<div class="box" role="dialog" aria-modal="true" aria-label="tutorials"><div class="head">${headTitle('tutorials', TUTORIALS_SAID.head)}<button type="button" class="x" id="tutorials-close">close</button></div>` +
      (tour ? `<div class="tour" role="note"><h3>${TOUR_SAID.head}</h3><p>${esc(tour === 'gated' ? TOUR_SAID.gated : TOUR_SAID.why)}</p></div>` : `<p>${TUTORIALS_SAID.why}</p>`) +
      `${lessonsHtml(games, tour === 'gated')}</div>`;
    if (tour) console.info(`[ui] tutorials shown after the first tutorial${tour === 'gated' ? ": held back until today's run" : ''}`);
    if (this.isOpen) return;
    this.held = !this.host.isPaused();
    if (this.held) this.host.togglePause(); // the game is held while the popup is up
    this.pop.hidden = false;
    window.addEventListener('keydown', this.key, true);
    this.pop.querySelector<HTMLButtonElement>(tour ? '#tutorials-close' : 'button.go')?.focus();
  }

  /** `playing`: a tutorial is about to begin, which sees to the pause itself. */
  close(playing = false): void {
    if (!this.isOpen) return;
    this.pop.hidden = true;
    window.removeEventListener('keydown', this.key, true);
    if (this.held && !playing && this.host.isPaused()) this.host.togglePause();
    this.held = false;
    if (!playing) this.host.closed?.();
  }
}
