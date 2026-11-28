import type { Host } from './host';

/** The words of the result's join button (plan M13; owner 2026-11-27). */
export const JOIN_SAID = {
  offer: 'join the community',
  busy: 'joining…',
  joined: 'joined',
  failed: 'could not join: try again',
} as const;

/** What the end overlay shows of the join: the button, or nothing; and a line under it when a join failed. */
export interface JoinShown {
  shown: boolean;
  text: string;
  disabled: boolean;
  note: string;
}

const HIDDEN: JoinShown = { shown: false, text: '', disabled: true, note: '' };

/**
 * `join the community` on the result of a run (plan M13; owner 2026-11-27): a button of its own on the end overlay,
 * never part of another, on every finished run until the player has joined. Whether it is offered is the host's to
 * say, asked once as the page loads (host.ts `mayJoin`): the website offers none, and Reddit not to a visitor who is
 * not logged in nor to a player who pressed it before. Pressed, it asks the host to join (`join`): the button then
 * reads `joined` and is off on that result, and is not there on the next; a join that failed says so in a line and
 * can be pressed again.
 *
 * DOM-free: `paint` is given what to show whenever it changes (`JoinUI` paints the overlay's button).
 */
export class JoinOffer {
  private state: 'no' | 'offer' | 'busy' | 'joined' = 'no';
  private failed = false;

  constructor(
    private readonly host: Pick<Host, 'mayJoin' | 'join'>,
    private readonly paint: (shown: JoinShown) => void,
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
    if (this.state === 'offer') return { shown: true, text: JOIN_SAID.offer, disabled: false, note: this.failed ? JOIN_SAID.failed : '' };
    return { shown: true, text: this.state === 'busy' ? JOIN_SAID.busy : JOIN_SAID.joined, disabled: true, note: '' };
  }

  private show(): void {
    this.paint(this.shown);
  }

  /** A run has finished and its result is up: a player who joined on an earlier result is offered nothing more. */
  result(): void {
    if (this.state === 'joined') this.state = 'no';
    this.failed = false;
    this.show();
  }

  /** The button was pressed. */
  async press(): Promise<void> {
    if (this.state !== 'offer') return;
    this.state = 'busy';
    this.failed = false;
    this.show();
    console.info('[ui] end overlay: join the community asked');
    const ok = await this.host.join().catch(() => false);
    this.state = ok ? 'joined' : 'offer';
    this.failed = !ok;
    this.show();
    console.info(`[ui] end overlay: ${ok ? JOIN_SAID.joined : JOIN_SAID.failed}`);
  }
}

/** The end overlay's join block (app.ts builds its markup: `#over-join`, a button and a line): `JoinOffer`, painted. */
export class JoinUI {
  private readonly offer: JoinOffer;

  constructor(box: HTMLElement, host: Pick<Host, 'mayJoin' | 'join'>) {
    const button = box.querySelector<HTMLButtonElement>('button')!;
    const note = box.querySelector<HTMLElement>('.note')!;
    this.offer = new JoinOffer(host, (shown) => {
      box.hidden = !shown.shown;
      button.textContent = shown.text;
      button.disabled = shown.disabled;
      note.textContent = shown.note;
      note.hidden = !shown.note;
    });
    button.addEventListener('click', () => void this.offer.press());
  }

  /** A run has finished (app.ts `setOver`). */
  result(): void {
    this.offer.result();
  }
}
