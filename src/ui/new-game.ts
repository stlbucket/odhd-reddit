import type { Egg } from './eggs';

export interface NewGameHost {
  isPaused(): boolean;
  togglePause(): void;
  /** Begin a new game on a new course: a plain one, or an easter egg (eggs.ts). */
  begin(egg: Egg | null): void;
}

/**
 * The `+` button's popup (owner 2026-11-26): it asks before the game being played is thrown away, and offers the two
 * easter eggs beside a plain new game. The game is held while it is up.
 */
export class NewGameUI {
  private readonly pop: HTMLElement;
  /** The popup paused the game, so cancelling lets it go on. */
  private held = false;

  constructor(
    doc: Document,
    private readonly host: NewGameHost,
  ) {
    this.pop = doc.createElement('div');
    this.pop.id = 'new-pop';
    this.pop.hidden = true;
    this.pop.innerHTML =
      '<div class="box" role="dialog" aria-modal="true" aria-label="new game"><h2>start a new game?</h2><p>The game you are playing ends here, and a new course is drawn.</p>' +
      '<div class="btns"><button type="button" data-new="" class="go" title="a brand-new random course">new game</button>' +
      '<button type="button" data-new="corgi" title="the dog is a corgi: he tears about wherever he likes, at the sheep as often as not, whatever he is told, and the sheep are jumpy">corgi mode</button>' +
      '<button type="button" data-new="pug" title="the dog is a pug: he tears about just the same, and the sheep take no notice">pug mode</button>' +
      '<button type="button" id="new-cancel">cancel</button></div></div>';
    doc.body.appendChild(this.pop);
    this.pop.addEventListener('click', (ev) => {
      const el = ev.target as HTMLElement;
      if (el === this.pop || el.id === 'new-cancel') return this.close();
      const egg = el.closest<HTMLElement>('button[data-new]')?.dataset.new;
      if (egg === undefined) return;
      this.close(true);
      this.host.begin(egg === 'corgi' || egg === 'pug' ? egg : null);
    });
  }

  get isOpen(): boolean {
    return !this.pop.hidden;
  }

  private readonly key = (ev: KeyboardEvent): void => {
    ev.stopImmediatePropagation(); // no command reaches the dog behind the popup
    if (ev.key === 'Escape') this.close();
  };

  open(): void {
    if (this.isOpen) return;
    this.held = !this.host.isPaused();
    if (this.held) this.host.togglePause();
    this.pop.hidden = false;
    window.addEventListener('keydown', this.key, true);
    this.pop.querySelector<HTMLButtonElement>('button.go')?.focus();
  }

  /** `beginning`: a new game is about to begin; either way the pause this popup made is taken off. */
  close(beginning = false): void {
    if (!this.isOpen) return;
    this.pop.hidden = true;
    window.removeEventListener('keydown', this.key, true);
    if ((this.held || beginning) && this.host.isPaused()) this.host.togglePause();
    this.held = false;
  }
}
