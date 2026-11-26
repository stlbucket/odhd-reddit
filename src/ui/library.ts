import { MODE_INFO } from '../game/modes';
import { lengthOf, type ListedRecording, whyNotRecorded } from '../game/recording';
import type { RunLog } from '../game/runlog';
import type { KeptRun } from '../game/session';
import { esc } from './format';
import type { KV } from './records';

/**
 * THE LIBRARY (owner 2026-11-26): the trophy button's popup, a table of every recorded game this page can play: its
 * name, its standard time (how long the recorded game took), the player's own best time on its course, and `play`,
 * which starts a game of the player's own there. The best times are kept in the browser's storage and nowhere else,
 * one per course: a game counts when it was won, by the player (not the demo handler), on settings nobody changed.
 */
export const BESTS_KEY = 'sheep.courseBest.v1';

type Course = Pick<RunLog, 'simVersion' | 'mode' | 'seed' | 'upright'>;

/** One key per course as a run log names it. The sim's version is part of it: another version plays the course another way. */
export const courseKey = (log: Course): string => `${log.simVersion}|${log.mode}|${log.seed}|${log.upright ? 'upright' : 'wide'}`;

export class CourseBests {
  private bests: Record<string, number> | null = null;

  constructor(private readonly kv: KV | null) {}

  private read(): Record<string, number> {
    if (this.bests) return this.bests;
    const out: Record<string, number> = {};
    try {
      const o = JSON.parse(this.kv?.getItem(BESTS_KEY) ?? 'null') as { v?: unknown; ticks?: unknown } | null;
      if (o && o.v === 1 && o.ticks && typeof o.ticks === 'object') for (const [k, t] of Object.entries(o.ticks)) if (typeof t === 'number' && t > 0) out[k] = t;
    } catch {
      /* unreadable: nothing saved */
    }
    return (this.bests = out);
  }

  /** The player's best time on a course, in ticks, or null: never won there. */
  best(log: Course): number | null {
    return this.read()[courseKey(log)] ?? null;
  }

  /** A game finished. True: it was won and is the player's best time on its course. */
  add(run: KeptRun): boolean {
    const log = run.log;
    if (log.demo || whyNotRecorded(log) || !log.claimed.won || log.claimed.bust) return false;
    const bests = this.read();
    const key = courseKey(log);
    const was = bests[key];
    if (was !== undefined && was <= log.ticks) return false;
    bests[key] = log.ticks;
    try {
      this.kv?.setItem(BESTS_KEY, JSON.stringify({ v: 1, ticks: bests }));
    } catch {
      /* full or refused: the best lives as long as the page does */
    }
    return true;
  }
}

export interface LibraryRow {
  id: string;
  title: string;
  game: string;
  standard: string;
  /** '' when the player has never won on the course. */
  best: string;
  /** The player's best is no slower than the standard time. */
  beaten: boolean;
}

export function libraryRows(games: readonly ListedRecording[], bests: CourseBests): LibraryRow[] {
  return games.map((r) => {
    const best = bests.best(r.log);
    return { id: r.id, title: r.title, game: MODE_INFO[r.log.mode].title, standard: lengthOf(r.log.ticks), best: best === null ? '' : lengthOf(best), beaten: best !== null && best <= r.log.ticks };
  });
}

export interface LibraryHost {
  isPaused(): boolean;
  togglePause(): void;
  /** Start a game of the player's own on this recorded game's course. */
  play(game: ListedRecording): void;
}

export class LibraryUI {
  private readonly pop: HTMLElement;
  private games: readonly ListedRecording[] = [];
  /** The popup paused the game, so closing it lets the game go on. */
  private held = false;

  constructor(
    doc: Document,
    private readonly bests: CourseBests,
    private readonly host: LibraryHost,
  ) {
    this.pop = doc.createElement('div');
    this.pop.id = 'library-pop';
    this.pop.hidden = true;
    doc.body.appendChild(this.pop);
    this.pop.addEventListener('click', (ev) => {
      const el = ev.target as HTMLElement;
      if (el === this.pop || el.id === 'library-close') return this.close();
      const id = el.closest<HTMLElement>('button[data-play]')?.dataset.play;
      const game = id === undefined ? undefined : this.games.find((g) => g.id === id);
      if (!game) return;
      this.close(true);
      this.host.play(game);
    });
  }

  get isOpen(): boolean {
    return !this.pop.hidden;
  }

  private readonly key = (ev: KeyboardEvent): void => {
    ev.stopImmediatePropagation(); // no command reaches the dog behind the popup
    if (ev.key === 'Escape') this.close();
  };

  open(games: readonly ListedRecording[]): void {
    this.games = games;
    const rows = libraryRows(games, this.bests);
    const body = rows.length
      ? rows.map((r) => `<tr><th scope="row">${esc(r.title)}<small>${esc(r.game)}</small></th><td>${r.standard}</td><td class="${r.beaten ? 'beaten' : ''}">${r.best || '—'}</td><td><button type="button" data-play="${esc(r.id)}" title="play this course yourself">play</button></td></tr>`).join('')
      : '<tr><td colspan="4" class="none">no recorded games for this page</td></tr>';
    this.pop.innerHTML =
      '<div class="box" role="dialog" aria-modal="true" aria-label="library"><h2>library</h2>' +
      `<div class="scroll"><table><thead><tr><th scope="col">game</th><th scope="col">standard</th><th scope="col">your best</th><th scope="col"><span class="sr">play</span></th></tr></thead><tbody>${body}</tbody></table></div>` +
      '<div class="btns"><button type="button" id="library-close">close</button></div></div>';
    if (this.isOpen) return;
    this.held = !this.host.isPaused();
    if (this.held) this.host.togglePause(); // the game is held while the popup is up
    this.pop.hidden = false;
    window.addEventListener('keydown', this.key, true);
  }

  /** `playing`: a game is about to begin, which sees to the pause itself. */
  close(playing = false): void {
    if (!this.isOpen) return;
    this.pop.hidden = true;
    window.removeEventListener('keydown', this.key, true);
    if (this.held && !playing && this.host.isPaused()) this.host.togglePause();
    this.held = false;
  }
}
