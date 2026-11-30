/**
 * Before a ram's stand-off (owner 2026-11-28): the game is held as the bar comes up, a 3-2-1 count is shown over the
 * pasture and the bar runs at its end. The first time a player meets one, a card says what is about to happen first,
 * and the count follows its `got it`. The page's own hold (the session's pause): the sim knows nothing of it, so a
 * run replays as it always did.
 */

/** Kept for the player (src/game/saved.ts `SAVED_KEYS`): the card has been shown. */
export const RAM_HELP_KEY = 'odhd.ramhelp.v1';
/** The count's first number, and how long each number stands, in ms. */
export const COUNT_FROM = 3;
export const COUNT_STEP_MS = 800;

/** The number the count shows `ms` after it began: 3, 2, 1, then null, the count is over. */
export function countAt(ms: number): number | null {
  const n = COUNT_FROM - Math.floor(Math.max(0, ms) / COUNT_STEP_MS);
  return n >= 1 ? n : null;
}

/** What the card says. */
export const RAM_HELP = {
  title: 'A Ram Stands His Ground',
  lines: [
    'A ram will not move for the dog. He turns to face him, and the only way past is a nip at his heel.',
    'After a count of 3-2-1 a marker sweeps the bar. Press <b>nip</b> (or space) while it is on the <b class="g">green</b>: the dog bites and the ram runs, for points.',
    'On the <b class="r">red</b> the ram stamps, a near miss, and it costs points. Before the red is a feint: he trots off, and it costs a few.',
    'No other button works until the stand-off is over.',
  ],
  go: 'got it',
} as const;

export interface StandoffIntroHost {
  isPaused(): boolean;
  /** Hold the game, or let it go: the page's pause, which nothing else may lift while this is on. */
  flipPause(): void;
  /** The card has been shown to this player before. */
  seen(): boolean;
  /** …and now it has. */
  see(): void;
  buzz(ms: number): void;
}

export class StandoffIntroUI {
  private readonly pop: HTMLElement;
  private readonly num: HTMLElement;
  private state: 'off' | 'card' | 'count' = 'off';
  private t0 = 0;
  private shown = 0;

  constructor(
    doc: Document,
    stage: HTMLElement,
    private readonly host: StandoffIntroHost,
  ) {
    this.pop = doc.createElement('div');
    this.pop.id = 'ram-pop';
    this.pop.hidden = true;
    this.pop.innerHTML =
      `<div class="box" role="dialog" aria-modal="true" aria-label="the stand-off"><h2>${RAM_HELP.title}</h2>` +
      RAM_HELP.lines.map((l) => `<p>${l}</p>`).join('') +
      `<div class="btns"><button type="button" class="go">${RAM_HELP.go}</button></div></div>`;
    doc.body.appendChild(this.pop);
    this.pop.querySelector('button.go')!.addEventListener('click', () => this.gotIt());
    this.num = doc.createElement('div');
    this.num.id = 'so-count';
    this.num.hidden = true;
    this.num.setAttribute('aria-live', 'assertive');
    stage.appendChild(this.num);
  }

  /** The card is up or the count is running: the game is held, and no press is the nip's. */
  get on(): boolean {
    return this.state !== 'off';
  }

  private readonly key = (ev: KeyboardEvent): void => {
    ev.stopImmediatePropagation(); // no key reaches the game behind the card
    if (ev.repeat) return;
    if (ev.key === 'Enter' || ev.key === ' ' || ev.key === 'Escape') {
      ev.preventDefault();
      this.gotIt();
    }
  };

  /**
   * A stand-off's first bar is up: hold the game; the card the first time, then the count. `card` false: the count
   * alone, and the card is still to come (a tutorial's stand-off, owner 2026-11-30: its popup says what the card would,
   * and nothing in a tutorial is answered with a button of a popup's own).
   */
  begin(now: number, card = true): void {
    if (this.on) return;
    if (!this.host.isPaused()) this.host.flipPause();
    if (!card || this.host.seen()) return this.count(now);
    this.host.see();
    this.state = 'card';
    this.pop.hidden = false;
    window.addEventListener('keydown', this.key, true);
    this.pop.querySelector<HTMLButtonElement>('button.go')?.focus();
    console.info('[standoff] first stand-off: the help card');
  }

  private gotIt(): void {
    if (this.state !== 'card') return;
    this.pop.hidden = true;
    window.removeEventListener('keydown', this.key, true);
    this.count(performance.now());
  }

  private count(now: number): void {
    this.state = 'count';
    this.t0 = now;
    this.shown = 0;
    this.num.hidden = false;
    this.frame(now);
  }

  /** Once a rendered frame: the count's number, and at its end the game goes on. */
  frame(now: number): void {
    if (this.state !== 'count') return;
    const n = countAt(now - this.t0);
    if (n === null) return this.end();
    if (n === this.shown) return;
    this.shown = n;
    this.num.textContent = String(n);
    this.num.classList.remove('tick');
    void this.num.offsetWidth; // the number's pop plays again
    this.num.classList.add('tick');
    this.host.buzz(30);
  }

  /** Over, or called off (the game behind it was replaced): the hold is lifted. */
  end(): void {
    if (!this.on) return;
    if (this.state === 'card') window.removeEventListener('keydown', this.key, true);
    this.state = 'off';
    this.pop.hidden = true;
    this.num.hidden = true;
    if (this.host.isPaused()) this.host.flipPause();
  }
}
