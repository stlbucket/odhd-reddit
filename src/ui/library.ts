import { LIBRARY_TOP, type LibraryBoard, type LibraryStanding, type LibraryStandings } from '../game/day-run';
import { MODE_INFO } from '../game/modes';
import { type Difficulty, lengthOf, type ListedRecording, whyNotRecorded } from '../game/recording';
import type { RunLog } from '../game/runlog';
import type { KeptRun } from '../game/session';
import { castHtml } from './cast';
import { creditsHtml } from './credits';
import type { Egg } from './eggs';
import { esc, fmt } from './format';
import { boardOpen } from './board';
import { type BoardLine, boardRows, boardSaid, WATCH_SAID, watchAsked } from './played';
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
 *
 * The library's boards (plan M21, owner 2026-11-28), where the host has them (Reddit: host.ts `libraryStandings`):
 * every recorded game has a board of its own, kept for as long as the sim's version stands. A player has one scored
 * run a day on each, begun by `play`, and only the last one is kept: its score stands, whether or not it is the
 * better. Each game is then a card, not a row of the table (owner 2026-11-28, `cardSaid`): its name with how many are
 * on its board, and `play` beside it; two rows of that board, drawn as every board's are, the leader's and the
 * player's own (one row where they are the same, and a line where the player has none); then `board`, which shows
 * the game's best ten in the popup's own box, `back` returning to the cards, and `tutorial`, `demo` and `watch`. The
 * recorded game's own result and the player's best on the device are not on a card: the board says both. A line over
 * the cards says the rule, and `play` reads `practice` once today's run on that game is spent, or to a visitor who is
 * not logged in. The standings are asked for each time the popup opens. Where the host has none (the website) the
 * popup is the table it was.
 */
export const BESTS_KEY = 'sheep.courseBest.v1';

/**
 * `Main Tutorial` (owner 2026-11-29): one button over the library's games, under the tabs, on the table and the cards
 * alike. It closes the library and asks the first visit's question again (welcome.ts), whose `yes` plays the first
 * tutorial. Not over a game's board, nor on the other tabs.
 */
export const MAIN_SAID = { name: 'Main Tutorial', why: 'the tutorial a first visit is offered: the commands, one at a time, on a real game' } as const;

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

/** What the popup says of the library's boards (plan M21). */
export const LIBRARY_SAID = {
  rule: 'One scored run a day on each game. Your last score stands on its board, even when it is lower.',
  loggedOut: 'Each game has a board. Log in to play for them: until then every game is practice.',
  play: 'play this course yourself: your one scored run on it today, and its score replaces the one that stands',
  practice: "play this course yourself, as practice: today's scored run on it is played",
  practiceOut: 'play this course yourself, as practice: you are not logged in',
  board: "this game's board: its best runs",
  when: 'all time',
  asking: 'asking…',
  none: 'the board could not be read: try again in a moment',
  empty: 'no runs yet',
  notOn: 'You are not on this board yet.',
};

/**
 * What a game's card says of its board: how many are on it, the rows shown (the leader's, then the player's own where
 * it is another), and a line for a player who is logged in and has no row there.
 */
export function cardSaid(st: LibraryStanding, loggedOut: boolean): { count: string; lines: BoardLine[]; note: string } {
  const lines = boardSaid({ game: '', of: st.of, top: st.leader ? [st.leader] : [], you: st.you }).lines.map((l) => ({ ...l, below: false }));
  return { count: st.of === 0 ? LIBRARY_SAID.empty : `${st.of} on the board`, lines, note: !loggedOut && st.of > 0 && !st.you ? LIBRARY_SAID.notOn : '' };
}

/** A board's line as a row's markup: what `boardRows` (played.ts) builds, as a string. */
const rowHtml = (l: BoardLine): string =>
  `<div class="row${l.you ? ' you' : ''}"><span class="place">${esc(l.place)}</span><span class="name" title="${esc(l.name)}">${esc(l.name)}</span><span class="rank">${esc(l.title)}</span><span class="points">${esc(l.points)}</span><span class="tick"${l.tick ? ' title="replayed by the server"' : ''}>${esc(l.tick)}</span></div>`;

/** `play` is practice on this game: the visitor is not logged in, or today's scored run on it is spent. */
export const isPractice = (all: LibraryStandings | null, id: string): boolean => !!all && (all.loggedOut || all.games[id]?.today === true);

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

/** The line under a game's name: which game it is and, where the list says, how hard (`Pasture · difficult`). */
export const kindSaid = (r: Pick<LibraryRow, 'game' | 'difficulty'>): string => (r.difficulty ? `${r.game} · ${r.difficulty}` : r.game);

export interface LibraryRow {
  id: string;
  title: string;
  game: string;
  /** How hard its course is, where the list says: shown after the game's kind, never in the name. */
  difficulty?: Difficulty;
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
    return { id: r.id, title: r.title, game: MODE_INFO[r.log.mode].title, ...(r.difficulty ? { difficulty: r.difficulty } : {}), standard: result(r.log), best: best && result(best), beaten: !!best && best.claimed.score >= r.log.claimed.score };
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
  /** `Main Tutorial`: the first visit's question, asked again (welcome.ts: watch the tutorial, yes or no). */
  mainTutorial(): void;
  /** Begin a new game on a new course as an easter egg (eggs.ts). */
  begin(egg: Egg): void;
  /** The live sim params: the cast tab draws each kind in the colour and at the size the field does. */
  params(): Record<string, unknown>;
  /** The player's standing on every library game's board (plan M21), asked as the popup opens; null: there are none. */
  standings(): Promise<LibraryStandings | null>;
  /** One library game's board, its best `LIBRARY_TOP` runs. */
  board(game: string, top: number): Promise<LibraryBoard | null>;
  /**
   * `watch` on a row of a game's board (plan S2): fetch the run at `rank`, `name`'s, and play it as a replay. `go` is
   * called once it is fetched and before it plays: it closes the popup, and answers false when the board is no longer
   * up, which calls the watching off. Why it was not played, or null.
   */
  watchBoard(game: ListedRecording, rank: number, name: string, go: () => boolean): Promise<string | null>;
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
  /** The player's standings on the games' boards, as last answered; null: the host has none, or has not answered. */
  private standings: LibraryStandings | null = null;
  /** The game whose board is up in place of the table, and what was answered of it (undefined: still asked for). */
  private boardOf: { id: string; title: string; board?: LibraryBoard | null } | null = null;
  /** Which asking an answer belongs to: one that comes after the popup closed, or after another was asked, is dropped. */
  private asked = 0;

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
      if (el.id === 'library-main') {
        this.close(); // the game it held goes on, and the question holds it again
        return this.host.mainTutorial();
      }
      const tab = el.closest<HTMLElement>('button[data-tab]')?.dataset.tab;
      if (tab === 'library' || tab === 'cast' || tab === 'credits') {
        this.tab = tab;
        this.boardOf = null;
        return this.draw();
      }
      if (el.closest('button[data-back]')) {
        this.boardOf = null;
        return this.draw();
      }
      const asked = watchAsked(el);
      if (asked) return this.watchBoard(asked.rank, asked.name);
      const boardId = el.closest<HTMLElement>('button[data-board]')?.dataset.board;
      const boardGame = boardId === undefined ? undefined : this.games.find((g) => g.id === boardId);
      if (boardGame) return this.showBoard(boardGame);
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
    this.boardOf = null;
    this.draw();
    // the boards (plan M21): what stood at the last opening shows until the answer comes, which draws the table again
    const asked = ++this.asked;
    void this.host.standings().catch(() => null).then((s) => {
      if (asked !== this.asked || !this.isOpen) return;
      this.standings = s;
      if (s) console.info(`[ui] library: boards for ${Object.keys(s.games).length} games${s.loggedOut ? ', not logged in' : ''}`);
      if (this.tab === 'library' && !this.boardOf) this.draw();
    });
    if (tour) console.info(`[ui] library tour shown after the first tutorial${tour === 'gated' ? ": the library is held back until today's run" : ''}`);
    if (this.isOpen) return;
    this.held = !this.host.isPaused();
    if (this.held) this.host.togglePause(); // the game is held while the popup is up
    this.pop.hidden = false;
    window.addEventListener('keydown', this.key, true);
  }

  /** `board` on a game's row: its board takes the table's place until `back`. */
  private showBoard(game: ListedRecording): void {
    const of = (this.boardOf = { id: game.id, title: game.title } as NonNullable<LibraryUI['boardOf']>);
    this.draw();
    void this.host.board(game.id, LIBRARY_TOP).catch(() => null).then((b) => {
      if (this.boardOf !== of || !this.isOpen) return;
      of.board = b;
      this.draw();
      if (b) console.info(`[ui] library: the board of ${game.id} shown: ${b.of} on it`);
    });
  }

  /** `watch` on a row of the board that is up (plan S2): it says it is fetching, then closes for the replay, or says why not. */
  private watchBoard(rank: number, name: string): void {
    const of = this.boardOf;
    const game = of && this.games.find((g) => g.id === of.id);
    const head = this.pop.querySelector<HTMLElement>('.gameboard .where');
    if (!of || !game || !head) return;
    const live = (): boolean => this.boardOf === of && this.isOpen;
    const buttons = (off: boolean): void => this.pop.querySelectorAll<HTMLButtonElement>('button[data-run]').forEach((b) => (b.disabled = off));
    head.textContent = WATCH_SAID.asking;
    buttons(true);
    void this.host
      .watchBoard(game, rank, name, () => {
        if (!live()) return false;
        this.close(true);
        return true;
      })
      .catch(() => WATCH_SAID.none)
      .then((no) => {
        if (!no || !live()) return;
        this.draw();
        const where = this.pop.querySelector<HTMLElement>('.gameboard .where');
        if (where) where.textContent = no;
      });
  }

  /** The popup's markup for the tab that is up: the table of recorded games, the cast, or the credits. */
  private draw(): void {
    const games = this.games;
    const cast = this.tab === 'cast';
    const all = this.standings;
    const rows = libraryRows(games, this.bests, (log, score) => this.host.rank(log, score));
    const cell = (r: Result) => `<b>${esc(r.title)}</b><i>${fmt(r.score)}</i><small>${r.time}</small>`;
    const acts: readonly (readonly [Watch, string, string])[] = [['tutorial', 'tutorial', 'the recorded game, stopping at each command for you to press it'], ['demo', 'demo', 'the recorded game, stopping at each command to say why: you only watch'], ['replay', 'watch', 'the recorded game as it went'], ['play', 'play', 'play this course yourself']];
    // `play` is the day's scored run on a game with a board, and practice once that is spent
    const act = (r: LibraryRow, as: Watch, name: string, title: string): [string, string] => {
      if (as !== 'play' || !all?.games[r.id]) return [name, title];
      return isPractice(all, r.id) ? ['practice', all.loggedOut ? LIBRARY_SAID.practiceOut : LIBRARY_SAID.practice] : [name, LIBRARY_SAID.play];
    };
    const row = (r: LibraryRow): string =>
      `<tr><th scope="row">${esc(r.title)}<small>${esc(kindSaid(r))}</small></th><td class="res" data-label="library">${cell(r.standard)}</td>` +
      `<td class="res${r.beaten ? ' beaten' : ''}" data-label="your best">${r.best ? `${cell(r.best)}<button type="button" data-watch="${esc(r.id)}" title="watch your best game on this course again">watch</button>` : '—'}</td>` +
      `<td class="acts">${acts.map((a) => button(r, a)).join('')}</td></tr>`;
    const button = (r: LibraryRow, [as, name, title]: (typeof acts)[number]): string => {
      const [said, why] = act(r, as, name, title);
      return `<button type="button" data-as="${as}" data-id="${esc(r.id)}" title="${why}"${this.tour && as === 'tutorial' ? ' class="coach-press"' : ''}>${said}</button>`;
    };
    // a game with a board (plan M21) is a card: its name and `play`, the leader's row and the player's own, then the rest
    const card = (r: LibraryRow): string => {
      const st = all?.games[r.id];
      const said = st ? cardSaid(st, !!all?.loggedOut) : null;
      return (
        `<div class="game"><div class="top"><h3>${esc(r.title)}<small>${esc(kindSaid(r))}${said ? ` · ${said.count}` : ''}</small></h3>${button(r, acts[3]!)}</div>` +
        (said?.lines.length ? `<div class="board"><div class="rows">${said.lines.map(rowHtml).join('')}</div></div>` : '') +
        (said?.note ? `<p class="note">${said.note}</p>` : '') +
        `<div class="acts">${st ? `<button type="button" data-board="${esc(r.id)}" title="${LIBRARY_SAID.board}">board</button>` : ''}${acts.slice(0, 3).map((a) => button(r, a)).join('')}</div></div>`
      );
    };
    const main = `<button type="button" class="main" id="library-main" title="${MAIN_SAID.why}">${MAIN_SAID.name}</button>`;
    const table = all
      ? `<p class="rule">${all.loggedOut ? LIBRARY_SAID.loggedOut : LIBRARY_SAID.rule}</p><div class="games">${rows.length ? rows.map(card).join('') : '<p class="none">no recorded games for this page</p>'}</div>`
      : `<table><thead><tr><th scope="col">game</th><th scope="col">library</th><th scope="col">your best</th><th scope="col"><span class="sr">tutorial, demo, watch and play</span></th></tr></thead><tbody>${rows.length ? rows.map(row).join('') : '<tr><td colspan="4" class="none">no recorded games for this page</td></tr>'}</tbody></table>`;
    // a game's board in the table's place: its heading, the player's place, the rows (filled below) and the places still open
    const shown = this.tab === 'library' ? this.boardOf : null;
    const said = shown?.board ? boardSaid(shown.board, 'board') : null;
    const board = shown
      ? `<div class="sub"><button type="button" data-back title="back to the library's games">back</button><h2>${esc(shown.title)}</h2></div>` +
        `<p class="where" aria-live="polite">${esc(said ? said.head.replace(/^board · /, `${LIBRARY_SAID.when} · `) : shown.board === null ? LIBRARY_SAID.none : LIBRARY_SAID.asking)}</p>` +
        `<div class="board"><div class="rows"${said?.lines.length ? '' : ' hidden'}></div><p class="open">${said ? esc(boardOpen(said.lines, LIBRARY_TOP, false)) : ''}</p></div>`
      : '';
    const tab = (id: Tab): string => `<button type="button" role="tab" data-tab="${id}" aria-selected="${this.tab === id}">${id}</button>`;
    const eggs =
      '<div class="eggs"><button type="button" data-egg="corgi" title="the dog is a corgi: he tears about wherever he likes, at the sheep as often as not, whatever he is told, and the sheep are jumpy">corgi mode</button>' +
      '<button type="button" data-egg="pug" title="the dog is a pug: he tears about just the same, and the sheep take no notice">pug mode</button></div>';
    this.pop.innerHTML =
      `<div class="box" role="dialog" aria-modal="true" aria-label="${this.tab}"><div class="head"><div class="tabs" role="tablist">${tab('library')}${tab('cast')}${tab('credits')}</div><button type="button" class="x" id="library-close">close</button></div>` +
      (this.tab === 'credits' ? `<div class="scroll credits">${creditsHtml()}</div>` : cast ? `<div class="scroll cast">${castHtml(this.host.params())}</div>` : shown ? `<div class="scroll gameboard">${board}</div>` : `<div class="scroll">${main}${table}</div>`) +
      eggs +
      (this.tour ? `<div class="tour" role="note"><h2>${TOUR_SAID.head}</h2><p>${esc(this.tour === 'gated' ? TOUR_SAID.gated : TOUR_SAID.why)}</p><button type="button" class="go" id="library-tour-ok">${TOUR_SAID.ok}</button></div>` : '') +
      '</div>';
    if (said) this.pop.querySelector('.gameboard .rows')?.replaceChildren(...boardRows(this.pop.ownerDocument, said.lines, true));
    this.pop.classList.toggle('touring', !!this.tour);
    if (this.tour) this.pop.querySelector<HTMLButtonElement>('#library-tour-ok')?.focus();
  }

  /** `playing`: a game is about to begin, which sees to the pause itself. */
  close(playing = false): void {
    if (!this.isOpen) return;
    this.pop.hidden = true;
    this.tour = null;
    this.boardOf = null;
    this.asked++;
    window.removeEventListener('keydown', this.key, true);
    if (this.held && !playing && this.host.isPaused()) this.host.togglePause();
    this.held = false;
  }
}
