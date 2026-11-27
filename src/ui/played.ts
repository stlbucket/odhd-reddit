export interface PlayedHost {
  /** `free play`: the game behind the popup goes on. */
  play(): void;
}

/** What the popup says of the day's run: the title it earned and its score, or that nothing of it was kept. */
export function playedResult(title: string, score: number | undefined): { title: string; score: string } {
  if (score === undefined) return { title: '', score: 'no score was kept for it' };
  return { title, score: `${score.toLocaleString('en-US')} points` };
}

/**
 * The day's run is played (owner 2026-11-27; host.ts `dayFirst` and `dayRun`): the player is told the title and the
 * score of that run, and that what follows is free play. Twice it is said: the moment the day's run finishes (app.ts
 * `frame`), and once per page load to a player who opens the day's game again (app.ts `startMode`), where the page
 * holds the game while it is up, as it does for `ready?` (ready.ts).
 */
export class PlayedUI {
  private readonly pop: HTMLElement;

  constructor(
    doc: Document,
    private readonly host: PlayedHost,
  ) {
    this.pop = doc.createElement('div');
    this.pop.id = 'played-pop';
    this.pop.hidden = true;
    this.pop.innerHTML =
      '<div class="box" role="dialog" aria-modal="true" aria-label="you have played today\'s run"><h2>you have played today\'s run</h2>' +
      '<p class="day"></p><p class="title"></p><p class="score"></p>' +
      '<p>You are now entering free play: play as much as you like, it does not change today\'s score.</p>' +
      '<div class="btns"><button type="button" id="played-ok" class="go">free play</button></div></div>';
    doc.body.appendChild(this.pop);
    this.pop.querySelector('#played-ok')!.addEventListener('click', () => {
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

  /** `day`: the day's name (`Day #1 · Fri 27 Nov`). `title`: what `score` earned on the day's course. No `score`: the run was closed with nothing kept. */
  open(day: string | null, title: string, score: number | undefined): void {
    if (this.isOpen) return;
    const said = playedResult(title, score);
    const set = (cls: string, text: string): void => {
      const el = this.pop.querySelector<HTMLElement>(`.${cls}`)!;
      el.textContent = text;
      el.hidden = !text;
    };
    set('day', day ?? '');
    set('title', said.title);
    set('score', said.score);
    this.pop.hidden = false;
    window.addEventListener('keydown', this.key, true);
    this.pop.querySelector<HTMLButtonElement>('#played-ok')?.focus();
    console.info("[ui] today's run is played: free play told");
  }

  close(): void {
    if (!this.isOpen) return;
    this.pop.hidden = true;
    window.removeEventListener('keydown', this.key, true);
  }
}
