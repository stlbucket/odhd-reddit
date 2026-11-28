import { MODE_INFO } from '../game/modes';
import { lengthOf, type ListedRecording, whyNotRecorded } from '../game/recording';
import type { RunLog } from '../game/runlog';
import type { KeptRun } from '../game/session';
import { castHtml } from './cast';
import { creditsHtml } from './credits';
import type { Egg } from './eggs';
import { esc, fmt } from './format';
import type { Watch } from './settings';
import type { KV } from './records';

/**
 * THE LIBRARY (owner 2026-11-26; 2026-11-27: the library button's popup, the trophy button's until then, which now
 * shows the day's board, board.ts): a table of every recorded game this page can play: its
 * name, what the recorded game came to and what the player's own best game on its course did (each the title earned
 * over the score, as the pad's game-over overlay writes them, with the time under; on the upright page each game is a
 * card instead of a row, game.css), then `tutorial`, `demo` and `watch`, which play the recorded game each its own way
 * as the game library's popup does (replay.ts), and `play`, which starts a game of the player's own there. Once the
 * player has scored there, a `watch` under their best plays that game again. The best games are kept in the browser's storage and nowhere else,
 * one per course, the one with the most points (the faster of two with the same): a game counts when it scored, played
 * by the player (not the demo handler), on settings nobody changed. At the foot of the popup, on every tab, are the
 * two easter eggs (owner 2026-11-27: they were the `+` button's popup's), each a new game on a new course (eggs.ts).
 * `close` is top right, beside the tabs (owner 2026-11-28: it was at the foot, with the eggs).
 * The popup has two tabs (owner 2026-11-27): `library`, the table, and `cast`, everybody on the field with a drawing
 * and a short bio (cast.ts). It opens on the library each time. A third tab (plan M19, owner 2026-11-28), `credits`:
 * who made the art, the voice, the sounds and the code, and that an AI model made the art and the voice (credits.ts).
 */
export const BESTS_KEY = 'sheep.courseBest.v1';

/**
 * The library shown once the first visit's tutorial has been played to its end (owner 2026-11-28; `LibraryUI.open`'s
 * `tour`): every `tutorial` button pulses blue, as a tutorial's own "press this" does, and a note over the foot of the
 * popup says the tutorials are always here. Nothing else in the popup takes a press until `got it`. `gated`: the
 * library is held back until the day's run is played (day-gate.ts), which the note then says, and `got it` closes it.
 */
export const TOUR_SAID = {
  head: 'the tutorials are always here',
  why: 'Every game in the library has a tutorial like the one you just played: press any of the buttons pulsing blue. Open the library with the books button, any time.',
  gated: "Every game in the library has a tutorial like the one you just played: the buttons pulsing blue. The books button opens the library once today's run is played.",
  ok: 'got it',
};
export type Tour = 'open' | 'gated';

type Course = Pick<RunLog, 'simVersion' | 'mode' | 'seed' | 'upright' | 'sheep'>;

/**
 * One key per course as a run log names it. The sim's version is part of it: another version plays the course another
 * way. So is a flock that is not the game's own (the day's Pasture); a log without one has the key it always had.
 */
export const courseKey = (log: Course): string => `${log.simVersion}|${log.mode}|${log.seed}|${log.upright ? 'upright' : 'wide'}${log.sheep === undefined ? '' : `|${log.sheep}`}`;

const isRun = (r: unknown): r is KeptRun => {
  const o = r as KeptRun | null;
  return !!o && typeof o === 'object' && typeof o.fingerprint === 'string' && !!o.log && typeof o.log === 'object' && typeof o.log.ticks === 'number' && o.log.ticks > 0 && Array.isArray(o.log.inputs);
};

export class CourseBests {
  /** Each best game whole (its run log and the fingerprint of where it ended), so it can be watched again. */
  private bests: Record<string, KeptRun> | null = null;

  constructor(private readonly kv: KV | null) {}

  private read(): Record<string, KeptRun> {
    if (this.bests) return this.bests;
    const out: Record<string, KeptRun> = {};
    try {
      const o = JSON.parse(this.kv?.getItem(BESTS_KEY) ?? 'null') as { v?: unknown; runs?: unknown } | null;
      if (o && o.v === 1 && o.runs && typeof o.runs === 'object') for (const [k, r] of Object.entries(o.runs)) if (isRun(r) && courseKey(r.log) === k) out[k] = r;
    } catch {
      /* unreadable: nothing saved */
    }
    return (this.bests = out);
  }

  /** The player's best game on a course, by points, or null: never scored there. */
  bestRun(log: Course): KeptRun | null {
    return this.read()[courseKey(log)] ?? null;
  }

  /** A game finished. True: it is the player's best on its course. */
  add(run: KeptRun): boolean {
    const log = run.log;
    const score = log.claimed.score;
    if (log.demo || whyNotRecorded(log) || log.claimed.bust || !(score > 0)) return false;
    const bests = this.read();
    const key = courseKey(log);
    const was = bests[key];
    if (was && (was.log.claimed.score > score || (was.log.claimed.score === score && was.log.ticks <= log.ticks))) return false;
    bests[key] = { log, fingerprint: run.fingerprint };
    try {
      this.kv?.setItem(BESTS_KEY, JSON.stringify({ v: 1, runs: bests }));
    } catch {
      /* full or refused: the best lives as long as the page does */
    }
    return true;
  }
}

/** What a game came to, as a row shows it. */
export interface Result {
  /** The title its score earned on the course, or BUST. */
  title: string;
  score: number;
  time: string;
}

export interface LibraryRow {
  id: string;
  title: string;
  game: string;
  /** The recorded game's own result. */
  standard: Result;
  /** The player's best game on the course, or null: never scored there. */
  best: Result | null;
  /** The player's best has no fewer points than the recorded game. */
  beaten: boolean;
}

/** `rank`: the title a score earns on a log's course (app.ts: it depends on the course). */
export function libraryRows(games: readonly ListedRecording[], bests: CourseBests, rank: (log: RunLog, score: number) => string): LibraryRow[] {
  const result = (log: RunLog): Result => ({ title: log.claimed.bust ? 'BUST' : rank(log, log.claimed.score), score: log.claimed.score, time: lengthOf(log.ticks) });
  return games.map((r) => {
    const best = bests.bestRun(r.log)?.log ?? null;
    return { id: r.id, title: r.title, game: MODE_INFO[r.log.mode].title, standard: result(r.log), best: best && result(best), beaten: !!best && best.claimed.score >= r.log.claimed.score };
  });
}

export interface LibraryHost {
  isPaused(): boolean;
  togglePause(): void;
  /** Start this recorded game watched as `as`, or, as `play`, a game of the player's own on its course. */
  playAs(game: ListedRecording, as: Watch): void;
  /** The title a score earns on a log's course. */
  rank(log: RunLog, score: number): string;
  /** Watch the player's best game on a recorded game's course again, as it went. */
  watch(run: KeptRun, title: string): void;
  /** Begin a new game on a new course as an easter egg (eggs.ts). */
  begin(egg: Egg): void;
  /** The live sim params: the cast tab draws each kind in the colour and at the size the field does. */
  params(): Record<string, unknown>;
}

type Tab = 'library' | 'cast' | 'credits';

export class LibraryUI {
  private readonly pop: HTMLElement;
  private games: readonly ListedRecording[] = [];
  /** The popup paused the game, so closing it lets the game go on. */
  private held = false;
  /** Which tab is up. */
  private tab: Tab = 'library';
  /** The tour after the first tutorial is up (`TOUR_SAID`). */
  private tour: Tour | null = null;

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
      if (this.tour) {
        // only `got it`, or a press beside the popup, ends the tour (game.css takes the rest of the popup's presses away)
        if (el !== this.pop && el.id !== 'library-tour-ok') return;
        const gated = this.tour === 'gated';
        this.tour = null;
        console.info('[ui] library tour: got it');
        return gated ? this.close() : this.draw();
      }
      if (el === this.pop || el.id === 'library-close') return this.close();
      const tab = el.closest<HTMLElement>('button[data-tab]')?.dataset.tab;
      if (tab === 'library' || tab === 'cast' || tab === 'credits') {
        this.tab = tab;
        return this.draw();
      }
      const egg = el.closest<HTMLElement>('button[data-egg]')?.dataset.egg;
      if (egg === 'corgi' || egg === 'pug') {
        this.close(true);
        if (this.host.isPaused()) this.host.togglePause(); // a new game begins: it is not left held (as the `+` popup's, new-game.ts)
        return this.host.begin(egg);
      }
      const btn = el.closest<HTMLElement>('button[data-as], button[data-watch]');
      const game = btn && this.games.find((g) => g.id === (btn.dataset.id ?? btn.dataset.watch));
      if (!btn || !game) return;
      const run = btn.dataset.watch === undefined ? null : this.bests.bestRun(game.log);
      this.close(true);
      if (run) this.host.watch(run, `your best on ${game.title}`);
      else this.host.playAs(game, btn.dataset.as as Watch);
    });
  }

  get isOpen(): boolean {
    return !this.pop.hidden;
  }

  private readonly key = (ev: KeyboardEvent): void => {
    ev.stopImmediatePropagation(); // no command reaches the dog behind the popup
    if (ev.key === 'Escape' || (this.tour && ev.key === 'Enter')) this.pop.click(); // as a press beside the popup: closes it, or ends the tour
  };

  /** `tour`: opened by the page after the first visit's tutorial, to say where the tutorials are kept (`TOUR_SAID`). */
  open(games: readonly ListedRecording[], tour: Tour | null = null): void {
    this.games = games;
    this.tab = 'library';
    this.tour = tour;
    this.draw();
    if (tour) console.info(`[ui] library tour shown after the first tutorial${tour === 'gated' ? ": the library is held back until today's run" : ''}`);
    if (this.isOpen) return;
    this.held = !this.host.isPaused();
    if (this.held) this.host.togglePause(); // the game is held while the popup is up
    this.pop.hidden = false;
    window.addEventListener('keydown', this.key, true);
  }

  /** The popup's markup for the tab that is up: the table of recorded games, the cast, or the credits. */
  private draw(): void {
    const games = this.games;
    const cast = this.tab === 'cast';
    const rows = libraryRows(games, this.bests, (log, score) => this.host.rank(log, score));
    const cell = (r: Result) => `<b>${esc(r.title)}</b><i>${fmt(r.score)}</i><small>${r.time}</small>`;
    const acts: readonly (readonly [Watch, string, string])[] = [['tutorial', 'tutorial', 'the recorded game, stopping at each command for you to press it'], ['demo', 'demo', 'the recorded game, stopping at each command to say why: you only watch'], ['replay', 'watch', 'the recorded game as it went'], ['play', 'play', 'play this course yourself']];
    const row = (r: LibraryRow): string =>
      `<tr><th scope="row">${esc(r.title)}<small>${esc(r.game)}</small></th><td class="res" data-label="library">${cell(r.standard)}</td>` +
      `<td class="res${r.beaten ? ' beaten' : ''}" data-label="your best">${r.best ? `${cell(r.best)}<button type="button" data-watch="${esc(r.id)}" title="watch your best game on this course again">watch</button>` : '—'}</td>` +
      `<td class="acts">${acts.map(([as, name, title]) => `<button type="button" data-as="${as}" data-id="${esc(r.id)}" title="${title}"${this.tour && as === 'tutorial' ? ' class="coach-press"' : ''}>${name}</button>`).join('')}</td></tr>`;
    const body = rows.length
      ? rows.map(row).join('')
      : '<tr><td colspan="4" class="none">no recorded games for this page</td></tr>';
    const tab = (id: Tab): string => `<button type="button" role="tab" data-tab="${id}" aria-selected="${this.tab === id}">${id}</button>`;
    const eggs =
      '<div class="eggs"><span>easter eggs</span><button type="button" data-egg="corgi" title="the dog is a corgi: he tears about wherever he likes, at the sheep as often as not, whatever he is told, and the sheep are jumpy">corgi mode</button>' +
      '<button type="button" data-egg="pug" title="the dog is a pug: he tears about just the same, and the sheep take no notice">pug mode</button></div>';
    this.pop.innerHTML =
      `<div class="box" role="dialog" aria-modal="true" aria-label="${this.tab}"><div class="head"><div class="tabs" role="tablist">${tab('library')}${tab('cast')}${tab('credits')}</div><button type="button" class="x" id="library-close">close</button></div>` +
      (this.tab === 'credits' ? `<div class="scroll credits">${creditsHtml()}</div>` : cast ? `<div class="scroll cast">${castHtml(this.host.params())}</div>` : `<div class="scroll"><table><thead><tr><th scope="col">game</th><th scope="col">library</th><th scope="col">your best</th><th scope="col"><span class="sr">tutorial, demo, watch and play</span></th></tr></thead><tbody>${body}</tbody></table></div>`) +
      eggs +
      (this.tour ? `<div class="tour" role="note"><h2>${TOUR_SAID.head}</h2><p>${esc(this.tour === 'gated' ? TOUR_SAID.gated : TOUR_SAID.why)}</p><button type="button" class="go" id="library-tour-ok">${TOUR_SAID.ok}</button></div>` : '') +
      '</div>';
    this.pop.classList.toggle('touring', !!this.tour);
    if (this.tour) this.pop.querySelector<HTMLButtonElement>('#library-tour-ok')?.focus();
  }

  /** `playing`: a game is about to begin, which sees to the pause itself. */
  close(playing = false): void {
    if (!this.isOpen) return;
    this.pop.hidden = true;
    this.tour = null;
    window.removeEventListener('keydown', this.key, true);
    if (this.held && !playing && this.host.isPaused()) this.host.togglePause();
    this.held = false;
  }
}
