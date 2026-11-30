import { headTitle } from './popup-head';
import type { LibraryStanding, LibraryStandings } from '../game/day-run';
import { MODE_INFO } from '../game/modes';
import { type Difficulty, lengthOf, type ListedRecording, whyNotRecorded } from '../game/recording';
import type { RunLog } from '../game/runlog';
import type { KeptRun } from '../game/session';
import { castHtml } from './cast';
import { creditsHtml } from './credits';
import type { Egg } from './eggs';
import { esc, fmt } from './format';
import { type BoardLine, boardSaid, WATCH_SAID } from './played';
import type { Watch } from './settings';
import type { KV } from './records';

/**
 * THE LIBRARY (owner 2026-11-26; 2026-11-27: the library button's popup, the trophy button's until then, which now
 * shows the day's board, board.ts): a table of every recorded game this page can play: its
 * name, what the recorded game came to and what the player's own best game on its course did (each the title earned
 * over the score, as the pad's game-over overlay writes them, with the time under; on the upright page each game is a
 * card instead of a row, game.css), then `analysis` (owner 2026-11-29: `tutorial` until then; the tutorials have a
 * button and a popup of their own, tutorials.ts, and no tutorial is listed here), `demo` and `watch`, which play the recorded game each its own way
 * as the game library's popup does (replay.ts), and `play`, which starts a game of the player's own there. Once the
 * player has scored there, a `watch` under their best plays that game again. The best games are kept in the browser's storage and nowhere else,
 * one per course, the one with the most points (the faster of two with the same): a game counts when it scored, played
 * by the player (not the demo handler), on settings nobody changed. At the foot of the popup, on every tab, are the
 * two easter eggs (owner 2026-11-27: they were the `+` button's popup's), each a new game on a new course (eggs.ts).
 * `close` is top right, beside the tabs (owner 2026-11-28: it was at the foot, with the eggs).
 * Since 2026-11-29 (owner) `library` is the one tab at the top, and `cast` and `credits` are two buttons at the foot,
 * on the left, opposite the easter eggs; each still shows its page in the popup's box. Nothing here is a tutorial or
 * leads to one (owner 2026-11-29): the tutorials button's popup is the one place for them (tutorials.ts).
 * Before that: two tabs (owner 2026-11-27): `library`, the table, and `cast`, everybody on the field with a drawing
 * and a short bio (cast.ts). It opens on the library each time. A third tab (plan M19, owner 2026-11-28), `credits`:
 * who made the art, the voice, the sounds and the code, and that an AI model made the art and the voice (credits.ts).
 *
 * The library's boards (plan M21, owner 2026-11-28), where the host has them (Reddit: host.ts `libraryStandings`):
 * every recorded game has a board of its own, kept for as long as the sim's version stands. A player has one scored
 * run a day on each, begun by `play`, and only the last one is kept: its score stands, whether or not it is the
 * better. Each game is then a card, not a row of the table (owner 2026-11-28, `cardSaid`): its name with how many are
 * on its board, and `play` beside it; two rows of that board, drawn as every board's are, the leader's and the
 * player's own (one row where they are the same, and a line where the player has none); then `board`, which shows
 * the game's best ten in the popup's own box, `back` returning to the cards, and `analysis`, `demo` and `watch`. The
 * recorded game's own result and the player's best on the device are not on a card: the board says both. A line over
 * the cards says the rule, and `play` reads `practice` once today's run on that game is spent, or to a visitor who is
 * not logged in. The standings are asked for each time the popup opens. Where the host has none (the website) the
 * popup is the table it was.
 *
 * Practice only (owner 2026-11-29): no game has `play`. Every one has `analysis`, `demo`, `watch` and `practice`, in
 * that order in one row, and `practice` is a game of the player's own on the course that no board takes. A game's
 * scored run of the day is begun from its board in the trophy button's popup (board.ts, `play`), which is where the
 * boards are shown: a card here still has its board's two rows, and no `board` button. Over the games, on every host,
 * one line: `Watch, learn, and practice the classic runs`. `practice` is off until the day's run is played.
 *
 * Which game each button shows (owner 2026-11-30): where the game has a board, `watch` plays the run at the top of
 * it, the all-time high, which is the one row the card shows, fetched from the host as a board's row is (`watchTop`);
 * `demo` plays the recorded game, the reference the owner captured (so did `analysis`, which is gone, owner 2026-11-30:
 * the buttons are `practice`, `demo` and `watch`, in that order, centred on a card; a card has how hard its game is
 * top right and does not say how many are on its board). A button with no game to show is
 * off and says why: `watch` on a board nobody is on, `demo` (and, where there are no boards,
 * `watch`) of a recorded game that has no run in it, as every one has after a `SIM_VERSION` bump until it is
 * captured again.
 */
export const BESTS_KEY = 'sheep.courseBest.v1';


/** What the popup says of the library's boards (plan M21). */
export const LIBRARY_SAID = {
  rule: 'Watch, learn, and practice the classic runs',
  practice: 'play this course yourself, as practice: it is not scored for any board',
  dayFirst: "play today's run first",
  top: "the board's best run, as it went",
  noTop: 'no run on this board yet',
  noGame: 'no library game is recorded for this course yet',
};

/**
 * What a game's card says of its board: the one row shown (and not how many are on it, owner 2026-11-30), the run at the top of it, the
 * all-time high (owner 2026-11-30: the player's own row was under it until then, and a line for a player with none;
 * their place is the Leader Boards' to say). It is marked as the player's when it is theirs.
 */
export function cardSaid(st: LibraryStanding): { lines: BoardLine[] } {
  return { lines: boardSaid({ game: '', of: st.of, top: st.leader ? [st.leader] : [], you: null }).lines };
}

/** A board's line as a row's markup: what `boardRows` (played.ts) builds, as a string. */
const rowHtml = (l: BoardLine): string =>
  `<div class="row${l.you ? ' you' : ''}"><span class="place">${esc(l.place)}</span><span class="name" title="${esc(l.name)}">${esc(l.name)}</span><span class="rank">${esc(l.title)}</span><span class="points">${esc(l.points)}</span><span class="tick"${l.tick ? ' title="replayed by the server"' : ''}>${esc(l.tick)}</span></div>`;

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

/**
 * The line under a game's name: which game it is and, where the list says, how hard (`Standoff City · difficult`).
 * Pasture is left out (owner 2026-11-29): it is the game nearly every one of them is, so its line is `difficult` alone.
 */
export const kindSaid = (r: Pick<LibraryRow, 'game' | 'difficulty'>): string =>
  [r.game === MODE_INFO.pasture.title ? '' : r.game, r.difficulty ?? ''].filter(Boolean).join(' · ');

export interface LibraryRow {
  id: string;
  title: string;
  game: string;
  /** How hard its course is, where the list says: shown after the game's kind, never in the name. */
  difficulty?: Difficulty;
  /** The recorded game has no run in it (0 ticks): nothing for `demo` or a `watch` of it to show. */
  none: boolean;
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
    return { id: r.id, title: r.title, game: MODE_INFO[r.log.mode].title, ...(r.difficulty ? { difficulty: r.difficulty } : {}), none: !(r.log.ticks > 0), standard: result(r.log), best: best && result(best), beaten: !!best && best.claimed.score >= r.log.claimed.score };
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
  /**
   * Watch the run at the top of a library game's board (owner 2026-11-30): its place and its player's name, as the
   * standing says them. `go`: the popup's leave to begin, asked once the run is here. Why it was not played, or null.
   */
  watchTop?(game: ListedRecording, rank: number, name: string, go: () => boolean): Promise<string | null>;
  /** The day's run is still to be played (owner 2026-11-29): every `play` is off until it is, `LIBRARY_SAID.dayFirst`. */
  dayFirst?(): boolean;
  /** Begin a new game on a new course as an easter egg (eggs.ts). */
  begin(egg: Egg): void;
  /** The live sim params: the cast tab draws each kind in the colour and at the size the field does. */
  params(): Record<string, unknown>;
  /** The player's standing on every library game's board (plan M21), asked as the popup opens; null: there are none. */
  standings(): Promise<LibraryStandings | null>;
}

type Tab = 'library' | 'cast' | 'credits';
const isTab = (t: unknown): t is Tab => t === 'library' || t === 'cast' || t === 'credits';

export class LibraryUI {
  private readonly pop: HTMLElement;
  private games: readonly ListedRecording[] = [];
  /** The popup paused the game, so closing it lets the game go on. */
  private held = false;
  /** Which tab is up. */
  private tab: Tab = 'library';
  /** The player's standings on the games' boards, as last answered; null: the host has none, or has not answered. */
  private standings: LibraryStandings | null = null;
  /** The game whose board is up in place of the table, and what was answered of it (undefined: still asked for). */
  /** Which asking an answer belongs to: one that comes after the popup closed, or after another was asked, is dropped. */
  private asked = 0;
  /** The run at the top of a board is being fetched to watch. */
  private fetching = false;
  /** The game whose top run could not be watched, and why: said on its card until the popup is opened again. */
  private failed: { id: string; why: string } | null = null;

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
      const tab = el.closest<HTMLElement>('button[data-tab]')?.dataset.tab;
      if (isTab(tab)) {
        this.tab = tab === this.tab ? 'library' : tab; // (the page that is showing, pressed again: back to the games)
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
      if (btn.dataset.top !== undefined) return this.watchTop(game, btn);
      const run = btn.dataset.watch === undefined ? null : this.bests.bestRun(game.log);
      this.close(true);
      if (run) this.host.watch(run, `your best on ${game.title}`);
      else this.host.playAs(game, btn.dataset.as as Watch);
    });
  }

  /** A card's `watch`: the run at the top of its board is fetched, and the popup closes for it, or the card says why not. */
  private watchTop(game: ListedRecording, btn: HTMLElement): void {
    const top = this.standings?.games[game.id]?.leader;
    if (!top || !this.host.watchTop || this.fetching) return;
    const asked = this.asked;
    const live = (): boolean => asked === this.asked && this.isOpen;
    this.fetching = true;
    btn.textContent = WATCH_SAID.asking;
    void this.host
      .watchTop(game, top.rank, top.username, () => {
        if (!live()) return false;
        this.close(true);
        return true;
      })
      .catch(() => WATCH_SAID.none)
      .then((no) => {
        this.fetching = false;
        if (!no || !live()) return;
        this.failed = { id: game.id, why: no };
        if (this.tab === 'library') this.draw();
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
    this.tab = 'library';
    this.failed = null;
    this.fetching = false;
    this.draw();
    // the boards (plan M21): what stood at the last opening shows until the answer comes, which draws the table again
    const asked = ++this.asked;
    void this.host.standings().catch(() => null).then((s) => {
      if (asked !== this.asked || !this.isOpen) return;
      this.standings = s;
      if (s) console.info(`[ui] library: boards for ${Object.keys(s.games).length} games${s.loggedOut ? ', not logged in' : ''}`);
      if (this.tab === 'library') this.draw();
    });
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
    const all = this.standings;
    const rows = libraryRows(games, this.bests, (log, score) => this.host.rank(log, score));
    const cell = (r: Result) => `<b>${esc(r.title)}</b><i>${fmt(r.score)}</i><small>${r.time}</small>`;
    const acts: readonly (readonly [Watch, string, string])[] = [['play', 'practice', LIBRARY_SAID.practice], ['demo', 'demo', 'the recorded game, stopping at each command to say why: you only watch'], ['replay', 'watch', 'the recorded game as it went']]; // in this order, and no `analysis` (owner 2026-11-30: analysis, demo, watch, practice until then)
    const row = (r: LibraryRow): string =>
      `<tr><th scope="row">${esc(r.title)}<small>${esc(kindSaid(r))}</small></th><td class="res" data-label="library">${cell(r.standard)}</td>` +
      `<td class="res${r.beaten ? ' beaten' : ''}" data-label="your best">${r.best ? `${cell(r.best)}<button type="button" data-watch="${esc(r.id)}" title="watch your best game on this course again">watch</button>` : '—'}</td>` +
      `<td class="acts">${acts.map((a) => button(r, a)).join('')}</td></tr>`;
    const button = (r: LibraryRow, [as, said, why]: (typeof acts)[number]): string => {
      const st = all?.games[r.id];
      const top = as === 'replay' && !!st; // `watch` of a game with a board: the run at the top of it, not the recorded game
      // off, and why: the day's run comes before any game of the player's own; and a button with no game to show (owner 2026-11-30)
      const no = as === 'play' ? (this.host.dayFirst?.() ? LIBRARY_SAID.dayFirst : '') : top ? (st.leader ? '' : LIBRARY_SAID.noTop) : r.none ? LIBRARY_SAID.noGame : '';
      return `<button type="button" data-as="${as}" data-id="${esc(r.id)}"${top ? ' data-top' : ''} title="${no || (top ? LIBRARY_SAID.top : why)}"${no ? ' disabled' : ''}>${said}</button>`;
    };
    // a game with a board (plan M21) is a card: its name, the leader's row and the player's own, then the buttons
    const card = (r: LibraryRow): string => {
      const st = all?.games[r.id];
      const said = st ? cardSaid(st) : null;
      return (
        // the game's kind under its name, how hard it is top right, and not how many are on its board (owner 2026-11-30)
        `<div class="game"><div class="top"><h3>${esc(r.title)}${r.game === MODE_INFO.pasture.title ? '' : `<small>${esc(r.game)}</small>`}</h3>${r.difficulty ? `<span class="hard">${esc(r.difficulty)}</span>` : ''}</div>` +
        (said?.lines.length ? `<div class="board"><div class="rows">${said.lines.map(rowHtml).join('')}</div></div>` : '') +
        (this.failed?.id === r.id ? `<p class="note">${esc(this.failed.why)}</p>` : '') +
        `<div class="acts">${acts.map((a) => button(r, a)).join('')}</div></div>`
      );
    };
    const rule = `<p class="rule">${LIBRARY_SAID.rule}</p>`;
    const table = all
      ? `${rule}<div class="games">${rows.length ? rows.map(card).join('') : '<p class="none">no recorded games for this page</p>'}</div>`
      : `${rule}<table><thead><tr><th scope="col">game</th><th scope="col">library</th><th scope="col">your best</th><th scope="col"><span class="sr">practice, demo and watch</span></th></tr></thead><tbody>${rows.length ? rows.map(row).join('') : '<tr><td colspan="4" class="none">no recorded games for this page</td></tr>'}</tbody></table>`;
    // the head is the library button's icon and the popup's name, plain words (owner 2026-11-29: it was a tab, which looked like a button)
    // the foot, the same on every page: cast and credits on the left (owner 2026-11-29: they were tabs at the top), the easter eggs opposite;
    // the one that is showing, pressed again, goes back to the library's games
    const foot = (id: Tab): string => `<button type="button" data-tab="${id}" aria-pressed="${this.tab === id}">${id}</button>`;
    const eggs =
      `<div class="foot"><div class="more">${foot('cast')}${foot('credits')}</div>` +
      '<div class="eggs"><button type="button" data-egg="corgi" title="the dog is a corgi: he tears about wherever he likes, at the sheep as often as not, whatever he is told, and the sheep are jumpy">corgi mode</button>' +
      '<button type="button" data-egg="pug" title="the dog is a pug: he tears about just the same, and the sheep take no notice">pug mode</button></div></div>';
    this.pop.innerHTML =
      `<div class="box" role="dialog" aria-modal="true" aria-label="${this.tab}"><div class="head">${headTitle('library', 'Library')}<button type="button" class="x" id="library-close">close</button></div>` +
      (this.tab === 'credits' ? `<div class="scroll credits">${creditsHtml()}</div>` : cast ? `<div class="scroll cast">${castHtml(this.host.params())}</div>` : `<div class="scroll">${table}</div>`) +
      eggs +
      '</div>';
  }

  /** `playing`: a game is about to begin, which sees to the pause itself. */
  close(playing = false): void {
    if (!this.isOpen) return;
    this.pop.hidden = true;
    this.asked++;
    window.removeEventListener('keydown', this.key, true);
    if (this.held && !playing && this.host.isPaused()) this.host.togglePause();
    this.held = false;
  }
}
