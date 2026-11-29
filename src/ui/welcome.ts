/**
 * The recorded game a first visit is offered as its tutorial, by its id in src/game/recordings/index.json
 * (owner 2026-11-29: Tutorial - Away & Easy, on the Training Paddock, made by `pnpm recording:tutorial`; Nice and Easy
 * stood in until then. day-run.test.ts plays it and shows it never spends the day's scored attempt). This is the
 * upright field's; where the page cannot play it (the landscape field, or it is gone), the first tutorial it can play
 * stands in, and then the first recorded game of the game being played (replay.ts `tutorialFor`).
 */
export const FIRST_TUTORIAL = 'tutorial-away-easy';

export interface WelcomeHost {
  isPaused(): boolean;
  togglePause(): void;
  /** `yes, play tutorial`: the tutorial starts. */
  tutorial(): void;
  /** `no, just play game`: the game under the popup goes on. */
  play(): void;
}

/**
 * A first visit where the day's run comes first (reddit/docs/plan.md, M10; owner 2026-11-27; host.ts `dayFirst`): a
 * popup that says new players are encouraged to watch a tutorial before their first game, with `yes, play tutorial`
 * and `no, just play game`. The game is held while it is up. It has no other way out: the choice is the point.
 */
export class WelcomeUI {
  private readonly pop: HTMLElement;
  private held = false;

  constructor(
    doc: Document,
    private readonly host: WelcomeHost,
  ) {
    this.pop = doc.createElement('div');
    this.pop.id = 'welcome-pop';
    this.pop.hidden = true;
    this.pop.innerHTML =
      '<div class="box" role="dialog" aria-modal="true" aria-label="welcome"><h2>new here?</h2>' +
      '<p>New players are encouraged to watch a short tutorial before playing for the first time: it shows the commands, one at a time, on a real game.</p>' +
      '<div class="btns"><button type="button" id="welcome-yes" class="go">yes, play tutorial</button><button type="button" id="welcome-no">no, just play game</button></div></div>';
    doc.body.appendChild(this.pop);
    this.pop.querySelector('#welcome-yes')!.addEventListener('click', () => {
      this.close();
      this.host.tutorial();
    });
    this.pop.querySelector('#welcome-no')!.addEventListener('click', () => {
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

  open(): void {
    if (this.isOpen) return;
    this.held = !this.host.isPaused();
    if (this.held) this.host.togglePause();
    this.pop.hidden = false;
    window.addEventListener('keydown', this.key, true);
    this.pop.querySelector<HTMLButtonElement>('#welcome-yes')?.focus();
    console.info('[ui] first visit: tutorial offered');
  }

  private close(): void {
    this.pop.hidden = true;
    window.removeEventListener('keydown', this.key, true);
    if (this.held && this.host.isPaused()) this.host.togglePause();
    this.held = false;
  }
}
