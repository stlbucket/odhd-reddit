export interface PracticeHost {
  /** `log in`: the host's own login (host.ts `logIn`). The popup stays: a login that is given up leaves the choice. */
  logIn(): void;
  /** `play as practice`: the game behind the popup goes on. */
  play(): void;
}

/** What a visitor who is not logged in is told (plan M14; owner 2026-11-27): the one copy of the words, for the popup, the result and the end overlay. */
export const PRACTICE_SAID = {
  head: 'you are not logged in: this is practice',
  why: "Log in to play for today's board: one scored run a day. A practice run is not kept and changes nothing.",
  logIn: 'log in',
  play: 'play as practice',
  /** The offer once a run is over: the result popup's button and the end overlay's. */
  offer: "log in to play for today's board",
  /** The result popup of a practice run. */
  resultHead: 'practice run',
  resultWhy: "You are not logged in: this run is practice and is not on today's board. Log in and your one scored run of the day is still to play.",
  resultOk: 'keep practising',
  /** The end overlay's line under the score. */
  over: "practice · not on today's board",
};

/**
 * A visitor who is not logged in (reddit/docs/plan.md, M14; owner 2026-11-27; host.ts `dayRun` `logged-out`): before
 * the day's course begins, a popup that says so, with `log in` and `play as practice`. The page holds the game while
 * it is up (app.ts `tellPractice`). `log in` opens the host's login and leaves the popup where it is.
 */
export class PracticeUI {
  private readonly pop: HTMLElement;
  private readonly day: HTMLElement;

  constructor(
    doc: Document,
    private readonly host: PracticeHost,
  ) {
    this.pop = doc.createElement('div');
    this.pop.id = 'practice-pop';
    this.pop.hidden = true;
    this.pop.innerHTML =
      `<div class="box" role="dialog" aria-modal="true" aria-label="${PRACTICE_SAID.head}"><h2>${PRACTICE_SAID.head}</h2>` +
      `<p class="day"></p><p>${PRACTICE_SAID.why}</p>` +
      `<div class="btns"><button type="button" id="practice-login" class="go">${PRACTICE_SAID.logIn}</button><button type="button" id="practice-play">${PRACTICE_SAID.play}</button></div></div>`;
    this.day = this.pop.querySelector<HTMLElement>('.day')!;
    doc.body.appendChild(this.pop);
    this.pop.querySelector('#practice-login')!.addEventListener('click', () => {
      console.info('[ui] practice: log in asked');
      this.host.logIn();
    });
    this.pop.querySelector('#practice-play')!.addEventListener('click', () => {
      this.close();
      this.host.play();
    });
  }

  private readonly key = (ev: KeyboardEvent): void => {
    ev.stopImmediatePropagation(); // no key reaches the game behind the popup
  };

  get isOpen(): boolean {
    return !this.pop.hidden;
  }

  /** `day`: the day's name (`Day #1 · Fri 27 Nov`), shown under the heading. */
  open(day: string | null): void {
    if (this.isOpen) return;
    this.day.textContent = day ?? '';
    this.day.hidden = !day;
    this.pop.hidden = false;
    window.addEventListener('keydown', this.key, true);
    this.pop.querySelector<HTMLButtonElement>('#practice-play')?.focus();
    console.info('[ui] not logged in: practice told');
  }

  /** Taken down without an answer (something else began: a recorded game). */
  close(): void {
    if (!this.isOpen) return;
    this.pop.hidden = true;
    window.removeEventListener('keydown', this.key, true);
  }
}
