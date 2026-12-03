import type { Host } from './host';

/** The words of the result's join button (plan M13; owner 2026-11-27). */
export const JOIN_SAID = {
  offer: 'join the community',
  busy: 'joining…',
  joined: 'joined',
  /** The popup of a join that did not go through (owner 2026-12-03): its head, what it says, its one button. */
  head: 'Join From the Subreddit for Now',
  why: 'You cannot join from inside the game yet. For now, join the subreddit directly: open its page and press Join.',
  ok: 'ok',
} as const;

/** What the end overlay shows of the join: the button, or nothing. */
export interface JoinShown {
  shown: boolean;
  text: string;
  disabled: boolean;
}

const HIDDEN: JoinShown = { shown: false, text: '', disabled: true };

/**
 * `join the community` on the result of a run (plan M13; owner 2026-11-27): a button of its own on the end overlay,
 * never part of another, on every finished run until the player has joined. Whether it is offered is the host's to
 * say, asked once as the page loads (host.ts `mayJoin`): the website offers none, and Reddit not to a visitor who is
 * not logged in nor to a player who pressed it before. Pressed, it asks the host to join (`join`): the button then
 * reads `joined` and is off on that result, and is not there on the next. A join that did not go through is no
 * error (owner 2026-12-03; an error line, `could not join: try again`, until then): a popup says that joining from
 * inside the game is not possible yet and that the subreddit is to be joined directly for now (`tell`), and the
 * button can be pressed again. Reddit refuses every subscribe of an app that is uploaded and not published, so on
 * Reddit that popup is what every press comes to for now.
 *
 * DOM-free: `paint` is given what to show whenever it changes (`JoinUI` paints the overlay's button), and `tell` is
 * called when a join did not go through (`JoinUI` opens the popup).
 */
export class JoinOffer {
  private state: 'no' | 'offer' | 'busy' | 'joined' = 'no';

  constructor(
    private readonly host: Pick<Host, 'mayJoin' | 'join'>,
    private readonly paint: (shown: JoinShown) => void,
    private readonly tell: () => void = () => {},
  ) {
    paint(HIDDEN);
    void host.mayJoin().then(
      (offer) => {
        if (!offer || this.state !== 'no') return;
        this.state = 'offer';
        this.show();
      },
      () => {},
    );
  }

  /** What the overlay shows now. */
  get shown(): JoinShown {
    if (this.state === 'no') return HIDDEN;
    if (this.state === 'offer') return { shown: true, text: JOIN_SAID.offer, disabled: false };
    return { shown: true, text: this.state === 'busy' ? JOIN_SAID.busy : JOIN_SAID.joined, disabled: true };
  }

  private show(): void {
    this.paint(this.shown);
  }

  /** A run has finished and its result is up: a player who joined on an earlier result is offered nothing more. */
  result(): void {
    if (this.state === 'joined') this.state = 'no';
    this.show();
  }

  /** The button was pressed. */
  async press(): Promise<void> {
    if (this.state !== 'offer') return;
    this.state = 'busy';
    this.show();
    console.info('[ui] end overlay: join the community asked');
    const ok = await this.host.join().catch(() => false);
    this.state = ok ? 'joined' : 'offer';
    this.show();
    console.info(`[ui] end overlay: ${ok ? JOIN_SAID.joined : 'no join from inside the game: told to join the subreddit directly'}`);
    if (!ok) this.tell();
  }
}

/**
 * The end overlay's join block (app.ts builds its markup: `#over-join`, a button): `JoinOffer`, painted; and the popup
 * of a join that did not go through, `#join-pop`, one box with what it says and `ok`.
 */
export class JoinUI {
  private readonly offer: JoinOffer;
  private readonly pop: HTMLElement;

  constructor(box: HTMLElement, host: Pick<Host, 'mayJoin' | 'join'>) {
    const doc = box.ownerDocument;
    const button = box.querySelector<HTMLButtonElement>('button')!;
    this.pop = doc.createElement('div');
    this.pop.id = 'join-pop';
    this.pop.hidden = true;
    this.pop.innerHTML =
      `<div class="box" role="dialog" aria-modal="true" aria-label="${JOIN_SAID.head}"><h2>${JOIN_SAID.head}</h2>` +
      `<p>${JOIN_SAID.why}</p><div class="btns"><button type="button" class="go">${JOIN_SAID.ok}</button></div></div>`;
    doc.body.appendChild(this.pop);
    this.pop.querySelector('button')!.addEventListener('click', () => this.close());
    this.offer = new JoinOffer(
      host,
      (shown) => {
        box.hidden = !shown.shown;
        button.textContent = shown.text;
        button.disabled = shown.disabled;
      },
      () => this.open(),
    );
    button.addEventListener('click', () => void this.offer.press());
  }

  private readonly key = (ev: KeyboardEvent): void => {
    ev.stopImmediatePropagation(); // no key reaches the game behind the popup
    if (ev.key === 'Escape' || ev.key === 'Enter') {
      ev.preventDefault();
      this.close();
    }
  };

  private open(): void {
    if (!this.pop.hidden) return;
    this.pop.hidden = false;
    window.addEventListener('keydown', this.key, true);
    this.pop.querySelector<HTMLButtonElement>('button')?.focus();
  }

  private close(): void {
    if (this.pop.hidden) return;
    this.pop.hidden = true;
    window.removeEventListener('keydown', this.key, true);
  }

  /** A run has finished (app.ts `setOver`). */
  result(): void {
    this.offer.result();
  }
}
