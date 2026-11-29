/** What floats up from the play button once a tutorial watched before the day's run is over (app.ts `oweDay`). */
export const PLAY_SAID = "play today's run";

export interface ReadyHost {
  /** `yes, play`: the day's run begins. */
  play(): void;
  /** `watch tutorial`: the first tutorial is played, and the day's run is owed (app.ts `watchFirst`). */
  tutorial(): void;
}

/**
 * Before the day's run begins (owner 2026-11-27; host.ts `dayFirst`; app.ts `holdDay`): the one popup there
 * (owner 2026-11-29: the first visit's welcome and `not yet` are gone from it). It asks "ready to play today's run?",
 * names the day, and has two ways out: `play today's run`, and `watch tutorial`, which plays the first tutorial and
 * leaves the run owed. The page holds the game while it is up (the session is paused, so no tick is stepped and
 * nothing is recorded): the run and its clock begin at `play today's run`.
 */
export class ReadyUI {
  private readonly pop: HTMLElement;
  private readonly day: HTMLElement;

  constructor(
    doc: Document,
    private readonly host: ReadyHost,
  ) {
    this.pop = doc.createElement('div');
    this.pop.id = 'ready-pop';
    this.pop.hidden = true;
    this.pop.innerHTML =
      '<div class="box" role="dialog" aria-modal="true" aria-label="ready to play today\'s run?"><h2>ready to play today\'s run?</h2>' +
      '<p class="day"></p><p>The clock starts when you press play.</p>' +
      '<div class="btns"><button type="button" id="ready-yes" class="go">play today\'s run</button><button type="button" id="ready-tutorial">watch tutorial</button></div></div>';
    this.day = this.pop.querySelector<HTMLElement>('.day')!;
    doc.body.appendChild(this.pop);
    this.pop.querySelector('#ready-yes')!.addEventListener('click', () => {
      this.close();
      this.host.play();
    });
    this.pop.querySelector('#ready-tutorial')!.addEventListener('click', () => {
      this.close();
      this.host.tutorial();
    });
  }

  private readonly key = (ev: KeyboardEvent): void => {
    ev.stopImmediatePropagation(); // no key reaches the game behind the popup
  };

  get isOpen(): boolean {
    return !this.pop.hidden;
  }

  /** `day`: the day's name (`Day #1 · Fri 27 Nov`), shown under the question. */
  open(day: string | null): void {
    if (this.isOpen) return;
    this.day.textContent = day ?? '';
    this.day.hidden = !day;
    this.pop.hidden = false;
    window.addEventListener('keydown', this.key, true);
    this.pop.querySelector<HTMLButtonElement>('#ready-yes')?.focus();
    console.info("[ui] today's run: ready asked");
  }

  /** Taken down without an answer (something else began: a recorded game). */
  close(): void {
    if (!this.isOpen) return;
    this.pop.hidden = true;
    window.removeEventListener('keydown', this.key, true);
  }
}
