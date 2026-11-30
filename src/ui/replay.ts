import { BULL_SAID, goalOf, HANDOVER_SAID, lessonFor, type Moment, momentLesson, pressesFor, watchSays } from '../game/coach';
import { MODE_INFO, TUTORIAL_BOARDS, type Mode } from '../game/modes';
import { type Moments, Playback } from '../game/playback';
import { DIFFICULTIES, isTutorial, lengthOf, type ListedRecording, recordingOf, whyNotRecorded } from '../game/recording';
import { RECORDINGS } from '../game/recordings';
import type { RunInput } from '../game/runlog';
import type { KeptRun, Session } from '../game/session';
import { copyBox } from './diag';
import { esc } from './format';
import { listedRuns, type PlayedRun } from './run-history';
import { isWatch, type Watch, WATCHES } from './settings';

/**
 * REPLAY MODE (issue #46): capture the game just played, and watch recorded games.
 *
 * A switch in the diagnostics popup (the start menu's `diagnostics` button), off by default and kept with the other
 * settings. The page imports this module once it is up (app.ts `loadReplay`), so it is a chunk of its own with the
 * recordings in it, and the main script does not carry them. It has:
 *   the popup of recorded games  opened by the page's game library button (`open`, owner 2026-11-25: it took the place of the
 *                    help popup, and the bar's own tutorial button is gone). How a recorded game is watched as
 *                    radios, a dropdown of the recordings this page can play (its field, upright or not, and the
 *                    host's games), `play`, which starts the chosen one on a new sim, at any time, and `commands summary`, the controls popup. Changing the
 *                    radio changes how a game already playing is watched
 *   Capture          copies the game on the page as it stands, finished or not (owner 2026-11-27: at any moment, to keep the
 *                    state of a bug; while a recorded game plays, the player's last finished one), as one block of JSON (src/game/recording.ts), logs it under
 *                    `[replay]` and shows it in a text box to copy by hand; a run that will not replay (one played on settings changed by hand) is not copied,
 *                    and the button and the line say why
 * How a recorded game is watched (settings.ts `Watch`) is kept on the device. Replay plays it
 *                    as it went. Demo stops the game before each command with a popup over the pasture: the command,
 *                    what it means to a shepherd and why it is given now (src/game/coach.ts), and `ok` carries on.
 *                    Tutorial stops the same way with the same words, lights the command's own button on the pad and
 *                    waits for that press (or its key); a command the pad on the page has no button for gets `ok`.
 *                    Both open with a popup that says what the game is for (coach.ts `goalOf`) and how it will be
 *                    watched; the game is already run to two seconds before its first command (playback.ts
 *                    `LEAD_TICKS`), so after `ok` that command comes at once. Both also stop, with `ok`, before each
 *                    confrontation with a ram or the bellwether; a demo also the first time a bull turns a sheep aside; a special
 *                    sheep that only comes near the dog gets no stop and no words (owner 2026-11-26) (playback.ts
 *                    `moment`, `MOMENTS` below). A command's first time in a game is told in two steps: what it means in herding, and
 *                    after `ok` why it is given now (in a tutorial the button is lit, and waited for, on the second).
 *                    A command or a moment explained once in a game is given only its "why now" after that.
 *                    Either way the command lands on the tick it was recorded on, so the game still replays exactly.
 * and a line over the foot of the pasture that says what is being replayed and, at its end, whether the game came to
 * the recording's fingerprint: "replayed exactly" or "DID NOT replay exactly".
 *
 * The capture button is on a bar, beside the demo button on the landscape page and on the upright page in the top
 * right corner of the field (owner 2026-11-25; it was a row of its own under the pasture), where the sound button is
 * on it too. The capture button is shown only with the switch on, and is never disabled;
 * the popup is every player's (owner 2026-11-25). Chosen as `replay`, the dropdown lists
 * the player's own last ten games before the recorded ones (run-history.ts). On a first visit the popup comes up
 * by itself, with `replay` disabled (`offer`). It is a setting of the page, the same wherever the game runs,
 * and nothing here calls a server.
 */
export interface ReplayHost {
  session: Session;
  /** The games this page offers (src/ui/host.ts `modes`). */
  modes: readonly Mode[];
  /** The page is laid out upright: the field its recordings must be of. */
  upright(): boolean;
  on(): boolean;
  /** The page's pause: the game is held while the popup of recorded games is up. */
  isPaused(): boolean;
  togglePause(): void;
  /** Open the controls popup (pad.ts): the popup's `commands summary`. */
  controls(): void;
  /** The player's last games, the newest first (run-history.ts). */
  runs(): readonly PlayedRun[];
  /** The last finished game's earned title (score.ts: its rank, BUST, or the waves cleared); empty when there is none. */
  earned(): string;
  /** Start a recorded game through the picture (app.ts `playRecording`): the page makes way, `start` begins it. Why not, or null. */
  play(start: () => string | null): string | null;
  watch(): Watch;
  setWatch(watch: Watch): void;
  /** Start a game of the player's own on this course (the popup's `play`). */
  playCourse(mode: Mode, seed: number, bench: { score: number; bust: boolean; ticks: number; game?: string; scored?: boolean }, sheep?: number): void;
  /** Hold every sound while the game is stopped at a command, as the pause does. */
  hold(on: boolean): void;
  /** Where a point of the field is on the stage, in its CSS pixels (view.ts `project`); null when it is behind the camera. */
  project(x: number, y: number): { x: number; y: number } | null;
  /** A recorded game watched as `watch` is over: played to its end, or `taken` by the player part-way. */
  over?(watch: Watch, taken: boolean): void;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Where on the stage the popup of a stop goes: of nine places (three across, three down) the one furthest from the
 * dog, never one that covers something in `avoid` (the pad and the bar of buttons, where they lie over the pasture)
 * unless every place does. A place over the dog, or over a sheep (`sheep`, each with `BODY` of room round it), is
 * taken only when no place is clear, and then the one over the fewest (owner 2026-11-25: the popup hides neither).
 * The foot of the pasture wins a tie. `foot`: room left under it for the replay line.
 */
export function placePopup(stage: { w: number; h: number }, box: { w: number; h: number }, dog: { x: number; y: number } | null, avoid: readonly Box[], margin = 10, foot = 44, sheep: readonly { x: number; y: number }[] = []): { x: number; y: number } {
  const xs = [(stage.w - box.w) / 2, margin, stage.w - box.w - margin];
  const ys = [stage.h - box.h - foot, (stage.h - box.h) / 2, margin];
  let best = { x: xs[0]!, y: ys[0]! };
  let bestScore = -Infinity;
  for (const y of ys) {
    for (const x of xs) {
      const hits = avoid.some((a) => x < a.x + a.w && a.x < x + box.w && y < a.y + a.h && a.y < y + box.h);
      // how far the dog is from the box (0: under it)
      const far = dog ? Math.hypot(Math.max(x - dog.x, 0, dog.x - (x + box.w)), Math.max(y - dog.y, 0, dog.y - (y + box.h))) : 0;
      const over = (p: { x: number; y: number }): boolean => p.x > x - BODY && p.x < x + box.w + BODY && p.y > y - BODY && p.y < y + box.h + BODY;
      const hidden = (dog && over(dog) ? DOG_WEIGHT : 0) + sheep.filter(over).length;
      const score = far - (hits ? 1e9 : 0) - hidden * 1e4;
      if (score > bestScore + 0.5) {
        bestScore = score;
        best = { x, y };
      }
    }
  }
  return { x: Math.max(0, best.x), y: Math.max(0, best.y) };
}

/** How far round the point an animal stands on its picture reaches, in CSS pixels: the popup keeps that far off. */
const BODY = 22;
/** Hiding the dog is as bad as hiding this many sheep. */
const DOG_WEIGHT = 50;

/** Where each special button is on the page (index.html), by the name its press goes by (app.ts `stopped`). */
const SPECIAL_BUTTONS: Record<string, string> = {
  nip: 'nip-btn', takeThis: 'take-this-btn', turn: 'turn-btn', leaveIt: 'leave-it-btn', takeThese: 'take-these-btn', takeThose: 'take-those-btn', getIn: 'get-in-btn', leaveThese: 'leave-these-btn',
};

/** What the popup's last line says in a tutorial: the press it waits for, or that this pad has no button for it. */
export function tutorialLine(name: string, hasButton: boolean): string {
  return hasButton ? `Press ${name.toUpperCase()}.` : `No ${name.toUpperCase()} button on this pad. Press ok.`;
}

/** What the library lists: the recordings of this page's field and of the games it offers, in the list's order. Never a tutorial (owner 2026-11-29: `tutorials`). */
export function playable(list: readonly ListedRecording[], upright: boolean, modes: readonly Mode[]): ListedRecording[] {
  return list.filter((r) => !isTutorial(r) && r.log.upright === upright && modes.includes(r.log.mode));
}

/**
 * What the tutorials button lists (owner 2026-11-29; tutorials.ts): the recorded games the list calls a tutorial, of
 * this page's field, in the list's order. One on a tutorials' board (the Training Paddock, the Training Field) is every
 * host's, whatever games it offers: those boards are no game of any start menu. One recorded on another game is only for a host that offers that game.
 */
export function tutorials(list: readonly ListedRecording[], upright: boolean, modes: readonly Mode[]): ListedRecording[] {
  return list.filter((r) => isTutorial(r) && r.log.upright === upright && (TUTORIAL_BOARDS.includes(r.log.mode) || modes.includes(r.log.mode)));
}

/** `named`: the game's name is one somebody gave it. A name the page made (a game of the player's own) does not say which game it is (owner 2026-11-27). */
export const optionLabel = (r: ListedRecording, named = true): string => `${r.title}${named ? ` · ${MODE_INFO[r.log.mode].title}` : ''} · ${lengthOf(r.log.ticks)}`;

/** When a game of the player's finished, as the dropdown says it: "Nov 25, 2:42 PM" in the device's own way. */
const whenOf = (at: number): string => new Date(at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/** The game the first visit's popup offers: the first one listed of the game just started, or none. */
export const firstGame = (shown: readonly ListedRecording[], mode: Mode): ListedRecording | null => shown.find((r) => r.log.mode === mode) ?? null;

/** The name the capture popup offers for a game (owner 2026-11-25): the title it earned, and how long it ran. */
export const captureName = (earned: string, mode: Mode, ticks: number): string => `${earned.trim() || MODE_INFO[mode].title}-${lengthOf(ticks)}`;

/**
 * The listed game whose course a log is on (its game, seed, field and flock), or none: a game played on a library
 * game's course, its `practice` or its scored `play`, is that game played again (owner 2026-11-30), so the capture
 * popup offers that game's own name and difficulty, ready for `pnpm recording:add --replace`.
 */
export const listedOn = (list: readonly ListedRecording[], log: { mode: Mode; seed: number; upright: boolean; sheep?: number }): ListedRecording | null =>
  list.find((r) => r.log.mode === log.mode && r.log.seed === log.seed && r.log.upright === log.upright && r.log.sheep === log.sheep) ?? null;

/** What the capture button says, always (owner 2026-11-25): its colour and its title say when the game cannot be captured. */
export const CAPTURE_LABEL = 'Capture';

/** What the page calls each way: a replay is `watch` (owner 2026-11-25). */
export const WATCH_NAME: Readonly<Record<Watch, string>> = { tutorial: 'tutorial', demo: 'demo', replay: 'watch', play: 'play' };

/** The ways that stop the game at its commands. */
export const stopsAs = (watch: Watch): boolean => watch === 'tutorial' || watch === 'demo';

/** What each radio of the popup says under its name. */
export const WATCH_SAYS: Readonly<Record<Watch, string>> = {
  tutorial: 'stops at each command, says what it means and why it is given now, and waits for you to press it yourself',
  demo: 'the same stops, and ok carries on: you only watch',
  replay: 'plays the game as it went, without stopping',
  play: 'you play it yourself: the same course, from the start',
};

/** What each way of watching stops at besides the commands (playback.ts): a tutorial at the confrontations only (owner 2026-11-25). */
export const MOMENTS: Readonly<Record<Watch, Moments>> = { demo: 'all', tutorial: 'confront', replay: 'none', play: 'none' };

export class ReplayUI {
  private readonly bar: HTMLElement;
  /** The popup of recorded games (`open`): the radios, the dropdown of games (`pick`) and `play`. */
  private readonly pop: HTMLElement;
  private readonly pick: HTMLSelectElement;
  private readonly playBtn: HTMLButtonElement;
  private readonly captureBtn: HTMLButtonElement;
  private readonly sayEl: HTMLElement;
  /** A tutorial has begun with no popup for its opening: its first command's popup is to say the goal. */
  private goalDue = false;
  /** The command whose popup says the goal: a tutorial's first. */
  private goalAt: RunInput | null = null;
  private readonly takeBtn: HTMLButtonElement;
  /** The recorded game playing is one of the tutorials (owner 2026-11-29): `take the dog` is not offered in it, by button or Esc. A library game's `analysis` keeps it. */
  private lesson = false;

  /** One of the tutorials is playing now: the page keeps the library and the day's board shut meanwhile (app.ts `lessonOn`). */
  get inLesson(): boolean {
    return this.lesson && this.playback?.state === 'playing';
  }
  /** The popup of a demo's or a tutorial's stop, over the pasture. */
  private readonly coach: HTMLElement;
  /** What the popup is up for (the playback's opening, its `pending` command or its `moment`), and how it was being watched when it went up. */
  private stopAt: RunInput | Moment | 'opening' | null = null;
  private stopAs: Watch = 'replay';
  /**
   * A command's or a moment's first time in a game is told in two popups, one after the other (owner 2026-11-25):
   * what it means in herding (a moment: what it is), and after `ok` why it comes now. True while the first is up.
   * One told before has only the second.
   * A tutorial's command is never two steps (owner 2026-11-29): both are said at once and the press gives it (`showStop`).
   */
  private meaning = false;
  /** Tutorial: the press that carries on, and its button; null when `ok` does. */
  private want: string | null = null;
  private lit: HTMLElement | null = null;
  private holding = false;
  private readonly list: readonly ListedRecording[] = RECORDINGS;
  private shown: ListedRecording[] = [];
  private playback: Playback | null = null;
  /** How the recorded game that is up is watched (`begin`). */
  private watching: Watch = 'replay';
  private title = '';
  private sayHtml = '';
  /** A line that is not the playback's (why a run was not captured), and when it goes (performance.now() ms). */
  private note = '';
  private noteUntil = 0;
  /** The popup is up as a first visit's (`offer`): what to do when it closes. */
  private offered: (() => void) | null = null;
  /** The stop's popup is asking whether to end the recorded game (`askTake`). */
  private asking = false;
  /** The question paused a replay (it has no stop to hold it): `endAsk` lets it go again. */
  private askPaused = false;

  constructor(
    private readonly doc: Document,
    private readonly host: ReplayHost,
  ) {
    this.sayEl = doc.createElement('div');
    this.sayEl.id = 'replay-say';
    doc.getElementById('stage')?.appendChild(this.sayEl);
    this.bar = doc.createElement('div');
    this.bar.id = 'replay-bar';
    this.pop = doc.createElement('div');
    this.pop.id = 'replay-choose';
    this.pop.hidden = true;
    this.pop.innerHTML =
      `<div class="box" role="dialog" aria-modal="true" aria-label="game library"><h2>Game Library</h2><div class="watch" role="radiogroup" aria-labelledby="replay-watch-name"><div class="legend" id="replay-watch-name">a recorded game</div>` +
      WATCHES.map((w) => `<label><input type="radio" name="replay-watch" value="${w}" /><b>${WATCH_NAME[w]}</b><span>${esc(WATCH_SAYS[w])}</span></label>`).join('') +
      `</div><label class="game">game<select id="replay-pick" aria-label="recorded games"></select></label>` +
      `<div class="btns"><button type="button" id="replay-choose-close">close</button><button type="button" id="replay-choose-controls">commands summary</button><button type="button" id="replay-choose-play">play</button></div></div>`;
    doc.body.appendChild(this.pop);
    this.pick = this.pop.querySelector<HTMLSelectElement>('#replay-pick')!;
    this.playBtn = this.pop.querySelector<HTMLButtonElement>('#replay-choose-play')!;
    this.playBtn.addEventListener('click', () => this.picked());
    this.pop.querySelector('#replay-choose-close')!.addEventListener('click', () => this.openPop(false));
    this.pop.querySelector('#replay-choose-controls')!.addEventListener('click', () => {
      this.openPop(false);
      host.controls(); // the controls popup (pad.ts): it holds the course itself while it is up
    });
    this.pop.addEventListener('click', (ev) => {
      if (ev.target === this.pop) this.openPop(false); // beside the box
    });
    this.pop.addEventListener('change', (ev) => {
      const el = ev.target as HTMLInputElement;
      if (el.name !== 'replay-watch' || !isWatch(el.value)) return;
      host.setWatch(el.value);
      if (this.playback) {
        this.playback.moments = MOMENTS[el.value];
        this.playback.stops = stopsAs(el.value);
      }
      this.syncWatch();
      this.fill(); // `replay` lists the player's own games too
      this.syncStop();
    });
    this.captureBtn = doc.createElement('button');
    this.captureBtn.id = 'replay-capture';
    this.captureBtn.type = 'button';
    this.captureBtn.addEventListener('click', () => {
      this.captureBtn.blur();
      this.capture();
    });
    this.captureBtn.textContent = CAPTURE_LABEL;
    // the way out of a recorded game: `take the dog`, a button of the bar for as long as one plays, replay, demo or
    // tutorial. A stop's popup does not carry it (owner 2026-11-26)
    this.takeBtn = doc.createElement('button');
    this.takeBtn.id = 'replay-take';
    this.takeBtn.type = 'button';
    this.takeBtn.hidden = true;
    this.takeBtn.textContent = 'take the dog';
    this.takeBtn.title = 'stop the recorded game here and work the dog yourself';
    this.takeBtn.addEventListener('click', () => {
      this.takeBtn.blur();
      this.askTake();
    });
    this.bar.append(this.takeBtn, this.captureBtn);
    this.syncWatch();
    this.coach = doc.createElement('div');
    this.coach.id = 'replay-coach';
    this.coach.setAttribute('role', 'dialog');
    this.coach.setAttribute('aria-live', 'polite');
    this.coach.addEventListener('click', (ev) => {
      const b = (ev.target as HTMLElement).closest<HTMLElement>('button[data-coach]');
      if (!b) return;
      if (b.dataset.coach === 'ok') this.carryOn();
      else if (b.dataset.coach === 'back') this.endAsk();
      else this.take(); // `end`: the game goes on from here, the player's
    });
    doc.getElementById('stage')?.appendChild(this.coach);
    // while the popup is up: Escape asks whether to leave the recorded game (and takes the question back), and where it has an ok button Enter and space
    // press it; on the question Enter and space take him (before the page's own keys)
    doc.defaultView?.addEventListener(
      'keydown',
      (ev) => {
        if (!this.pop.hidden) {
          // the popup of recorded games is up: Escape closes it, and no key reaches the dog
          if (ev.key === 'Escape') this.openPop(false);
          else if (ev.key === 'Tab' || this.pop.contains(ev.target as Node)) return; // (its own radios, dropdown and buttons)
          ev.preventDefault();
          ev.stopImmediatePropagation();
          return;
        }
        if (!this.stopAt && !this.asking) return;
        const ok = (this.asking || !this.want) && (ev.key === 'Enter' || ev.key === ' ');
        if (ev.key !== 'Escape' && !ok) return;
        ev.preventDefault();
        ev.stopImmediatePropagation();
        if (ev.repeat) return;
        if (this.asking) {
          if (ok) this.take();
          else this.endAsk();
        } else if (ok) this.carryOn();
        else if (!this.lesson) this.askTake();
      },
      true,
    );
    console.info(`[replay] replay mode: ${this.list.length} recorded games`);
    this.place(host.upright());
  }

  /** The length, in ticks, of the recorded game that is playing or has played to its end; null once the dog is taken or a new run began. */
  get recordedTicks(): number | null {
    return this.playback ? this.playback.recording.log.ticks : null;
  }

  /** Lay the bar out for the page as it now is, and list what that page can play. */
  place(upright: boolean): void {
    const doc = this.doc;
    // the sound button (index.html `#mute-btn`, settings.ts) is the bar's on every upright page, in the corner, capture
    // coming and going on its left (owner 2026-11-25); on the landscape page it is back in its row, before the gear
    const mute = doc.getElementById('mute-btn');
    if (upright) {
      doc.getElementById('stage')?.appendChild(this.bar); // the top right corner of the field (game.css)
      if (mute) this.bar.appendChild(mute);
    } else {
      doc.getElementById('cam-bar')?.after(this.bar); // under the row of icon buttons
      if (mute?.parentElement === this.bar) doc.getElementById('settings-btn')?.before(mute);
    }
    this.fill();
  }

  /** The popup of recorded games, by the page's game library button (app.ts). */
  open(): void {
    if (this.pop.hidden) this.openPop(true);
  }

  /** The radios, from how a recorded game is watched now. */
  private syncWatch(): void {
    const watch = this.host.watch();
    for (const r of this.pop.querySelectorAll<HTMLInputElement>('input[name="replay-watch"]')) r.checked = r.value === watch;
  }

  /** Show or hide the popup of recorded games. */
  private openPop(on: boolean): void {
    if (on) {
      const plain = !!this.offered; // a first visit: no replay to be had
      if (plain && this.host.watch() === 'replay') this.host.setWatch('tutorial');
      this.replayRadio().disabled = plain;
      this.syncWatch();
      this.fill();
    }
    if (on && this.pop.hidden) {
      if (!this.host.isPaused()) this.host.togglePause(); // the game is held while the popup is up (owner 2026-11-25)
    } else if (!on && !this.pop.hidden) {
      if (this.host.isPaused()) this.host.togglePause(); // and goes on when it closes, even one that was paused before
    }
    this.pop.hidden = !on;
    if (!on && this.offered) {
      const closed = this.offered;
      this.offered = null;
      closed();
    }
    if (on) this.pop.querySelector<HTMLInputElement>('input[name="replay-watch"]:checked')?.focus();
  }

  private replayRadio(): HTMLInputElement {
    return this.pop.querySelector<HTMLInputElement>('input[name="replay-watch"][value="replay"]')!;
  }

  /**
   * Not called since 2026-11-27 (a first visit gets welcome.ts's question on every host). A first visit (owner 2026-11-25): this popup comes up by itself, where the welcome popup did,
   * with the game held under it as always, a game of `mode` chosen and `replay` not to be had: a new player is here to be shown, not to watch. False,
   * and nothing is shown, when the page has no recorded game of `mode`. `closed`: the popup went, by `play` or not.
   */
  offer(mode: Mode, closed: () => void): boolean {
    if (!this.pop.hidden) return false;
    this.fill();
    const game = firstGame(this.shown, mode);
    if (!game) return false;
    this.offered = closed;
    this.openPop(true);
    this.pick.value = game.id;
    console.info(`[replay] first visit: offered ${game.id}`);
    return true;
  }

  private fill(): void {
    // watched as a replay: the player's own last games first (owner 2026-11-25), then the recorded ones
    const mine = this.host.watch() === 'replay' ? listedRuns(this.host.runs(), this.host.upright(), this.host.modes, whenOf) : [];
    const recorded = playable(this.list, this.host.upright(), this.host.modes);
    this.shown = [...mine, ...recorded];
    const was = this.pick.value;
    const opts = (rs: readonly ListedRecording[], named = true) => rs.map((r) => `<option value="${esc(r.id)}">${esc(optionLabel(r, named))}</option>`).join('');
    this.pick.innerHTML = !this.shown.length ? '<option value="">no recorded games for this page</option>' : mine.length ? `<optgroup label="your last games">${opts(mine, false)}</optgroup><optgroup label="recorded games">${opts(recorded)}</optgroup>` : opts(recorded);
    this.pick.disabled = this.playBtn.disabled = this.shown.length === 0;
    if (this.shown.some((r) => r.id === was)) this.pick.value = was; // else the first
  }

  /** `play` in the popup: the chosen game starts, watched as the radio says. */
  private picked(): void {
    const r = this.shown.find((e) => e.id === this.pick.value);
    if (!r) return;
    this.openPop(false);
    const watch = this.host.watch();
    if (watch === 'play') return this.playOwn(r);
    this.begin(r, watch);
  }

  /** The recorded games this page can play (its field, the host's games): the library's rows (library.ts). */
  library(): ListedRecording[] {
    return playable(this.list, this.host.upright(), this.host.modes);
  }

  /** The library's buttons on a recorded game (library.ts): it starts watched as `watch`, as if chosen in the popup here. */
  playAs(r: ListedRecording, watch: Watch): void {
    if (watch === 'play') return this.playOwn(r);
    this.host.setWatch(watch);
    this.begin(r, watch);
  }

  /** Not watched: a recorded game's course is the player's, a game of their own from the start (`play` here, `practice` in the library). `scored`: begun by `play` under its board in the trophy button's popup, so it may be the game's scored run of the day (app.ts `libRunSender`). */
  playOwn(r: ListedRecording, scored = false): void {
    this.playback = null;
    this.host.playCourse(r.log.mode, r.log.seed, { score: r.log.claimed.score, bust: r.log.claimed.bust, ticks: r.log.ticks, game: r.id, scored }, r.log.sheep);
    console.info(`[replay] playing the course of ${r.id}: ${r.log.mode} seed ${r.log.seed}${scored ? ', for its board' : ''}`);
  }

  /** Why the game that last finished cannot be watched again, or null when it can (`watchLast`). */
  lastWhy(): string | null {
    const run = this.host.session.lastRun;
    if (!run) return 'no game of yours has finished yet';
    const why = whyNotRecorded(run.log);
    return why ? `the last game ${why}` : null;
  }

  /** Watch the game that last finished again, as it went (the pad's `watch last run` at a game's end, app.ts). Why not, or null. */
  watchLast(): string | null {
    const run = this.host.session.lastRun;
    const why = this.lastWhy();
    if (!run || why) return why;
    const no = this.begin({ ...recordingOf(run), id: 'last-run', title: 'your last run' }, 'replay');
    if (!no) this.lastRunOf = this.host.session.sim.run;
    return no;
  }

  /** The run that is `watch last run`'s playback, while that run is the session's (app.ts: its result is not counted up again where the day's run comes first). */
  private lastRunOf: unknown = null;
  get watchingLast(): boolean {
    return this.lastRunOf !== null && this.lastRunOf === this.host.session.sim.run;
  }

  /** The tutorials this page can play (its field): the tutorials button's list (tutorials.ts). */
  tutorials(): ListedRecording[] {
    return tutorials(this.list, this.host.upright(), this.host.modes);
  }

  /**
   * The recorded game a first visit is shown as its tutorial: the tutorial named `id` if this page can play it, else
   * the first tutorial it can (the landscape page's is another recording of the same lesson), else the first recorded
   * game of `mode`; or none.
   */
  tutorialFor(id: string, mode: Mode): ListedRecording | null {
    const lessons = this.tutorials();
    return lessons.find((r) => r.id === id) ?? lessons[0] ?? firstGame(this.library(), mode);
  }

  /** Start `r` as a tutorial, with no popup of this page's own (welcome.ts). Why not, or null. */
  playTutorial(r: ListedRecording): string | null {
    return this.begin(r, 'tutorial');
  }

  /** Watch a kept game of the player's again, as it went (the library's `watch`: their best on a course). Why not, or null. */
  watchRun(run: KeptRun, title: string): string | null {
    return this.begin({ ...recordingOf(run), id: 'best-run', title }, 'replay');
  }

  /** How many times `YOU HAVE THE DOG` flashes over the field when a tutorial ends at its bull (`handOver`; game.css `#handover`). */
  static readonly HANDOVER_FLASHES = 3;

  /** The tutorial has ended at its bull: `YOU HAVE THE DOG` flashes over the field, three times, and is gone. The game is going on under it, the player's. */
  private handOver(): void {
    this.doc.getElementById('handover')?.remove();
    const el = this.doc.createElement('div');
    el.id = 'handover';
    el.setAttribute('role', 'status');
    el.textContent = HANDOVER_SAID;
    el.style.animationIterationCount = String(ReplayUI.HANDOVER_FLASHES);
    el.addEventListener('animationend', () => el.remove());
    this.doc.defaultView?.setTimeout(() => el.remove(), 4000); // (no animation played: it still goes)
    this.doc.getElementById('stage')?.appendChild(el);
  }

  /** Start a recorded game on a new sim, watched as `watch`. Why not, or null. */
  private begin(r: ListedRecording, watch: Watch): string | null {
    // however the last recorded game was watched, this one is watched as it is begun (owner 2026-11-30: a tutorial begun
    // after a library game's `watch` or `demo` was shown with `ok` cards, as a demo is, and no button to press)
    if (this.host.watch() !== watch) this.host.setWatch(watch);
    const p = new Playback(this.host.session, r, () => this.changed(), stopsAs(watch));
    p.moments = MOMENTS[watch];
    const no = this.host.play(() => p.start());
    if (no) {
      this.say(`not played: ${no}`);
      console.info(`[replay] not played: ${r.id}: ${no}`);
      return no;
    }
    this.playback = p;
    this.watching = watch;
    this.lesson = isTutorial(r);
    this.title = r.title;
    this.note = '';
    console.info(`[replay] playing ${r.id} as ${watch}: ${r.log.mode} seed ${r.log.seed}, ${r.log.ticks} ticks, ${r.log.inputs.length} inputs`);
    this.syncStop();
    return null;
  }

  /** The playback ended or was taken, or it stopped at a command or went on from one (the frame shows that: `syncStop`). */
  private changed(): void {
    const p = this.playback;
    if (!p || p.state === 'playing') return;
    if (p.state === 'exact') console.info(`[replay] replayed exactly: ${this.title}, fingerprint ${p.endedAt}`);
    else if (p.state === 'differs') console.warn(`[replay] DID NOT replay exactly: ${this.title}: the game ended at fingerprint ${p.endedAt}, the recording says ${p.recording.fingerprint}`);
    else {
      console.info(`[replay] taken at tick ${this.host.session.runTick}: ${this.title}`);
      this.playback = null;
      this.say('replay ended: the dog is yours');
    }
    this.host.over?.(this.watching, p.state === 'taken');
  }

  // ---- a demo's or a tutorial's stop at a command --------------------------------------------------------------

  /** A button of the pad or beside it that is on the page now, by the name its press goes by. */
  private button(name: string): HTMLElement | null {
    const id = SPECIAL_BUTTONS[name];
    const el = id ? this.doc.getElementById(id) : this.doc.querySelector<HTMLElement>(`#controls button[data-cmd="${name}"]`);
    return el && !el.hidden && el.getClientRects().length > 0 ? el : null;
  }

  /** Put the popup up for the command the playback is stopped at, or take it down: once per frame and after each answer. */
  private syncStop(): void {
    const p = this.playback;
    const as = this.host.watch();
    // a tutorial has no popup for its opening (owner 2026-11-30: it had `ok`, and nothing in a tutorial is answered with
    // a button of a popup's own): the game goes on to its first command, whose popup says the goal over the command
    if (p && p.state === 'playing' && p.opening && as === 'tutorial') {
      this.goalDue = true;
      p.open();
      console.info(`[replay] tutorial of ${p.recording.log.mode}: no opening popup, the goal is said with the first command`);
    }
    const at = p && p.state === 'playing' ? (p.opening ? 'opening' : (p.pending ?? p.moment)) : null;
    if (at === this.stopAt && (!at || as === this.stopAs)) return;
    this.meaning = !!at && at !== 'opening' && !p?.repeat && (at !== this.stopAt || this.meaning); // (a change of how it is watched keeps the step)
    this.showStop(at, as);
  }

  /** Draw the popup for what the game is stopped at, at the step it is on. */
  private showStop(at: RunInput | Moment | 'opening' | null, as: Watch): void {
    const p = this.playback;
    this.lit?.classList.remove('coach-press');
    this.asking = false;
    this.lit = null;
    this.want = null;
    this.stopAt = at;
    this.stopAs = as;
    this.coach.classList.toggle('on', !!at);
    if (this.holding !== !!at) this.host.hold((this.holding = !!at));
    if (!at || !p) return;
    if (at === 'opening') {
      // what the game is for, before its first command (owner 2026-11-25)
      const mode = p.recording.log.mode;
      this.coach.className = `on ${as}`;
      this.coach.innerHTML =
        `<p class="head"><span class="cmd">${esc(as === 'tutorial' ? 'Tutorial' : 'Demo')}: ${esc(MODE_INFO[mode].title)}</span></p>` +
        `<p><i>The goal</i>${esc(goalOf(mode))}</p><p><i>How this ${as} goes</i>${esc(watchSays(as === 'tutorial'))}</p>` +
        `<div class="btns"><button type="button" data-coach="ok">ok</button></div>`;
      this.placeStop();
      console.info(`[replay] opening at tick ${this.host.session.runTick}: ${as} of ${mode}`);
      return;
    }
    const sim = this.host.session.sim;
    const cmd = p.pending;
    if (as === 'tutorial' && !cmd && p.moment?.kind === 'bull') {
      // a tutorial's bull (owner 2026-11-30): one line and `ok`, which ends the tutorial where it stands (`carryOn`)
      const said = BULL_SAID;
      this.meaning = false;
      this.coach.className = `on ${as}`;
      this.coach.innerHTML = `<p class="head"><span class="cmd">${esc(said)}</span></p><div class="btns"><button type="button" data-coach="ok">ok</button></div>`;
      this.placeStop();
      console.info(`[replay] stopped at tick ${this.host.session.runTick} for a bull: "${said}"`);
      return;
    }
    const lesson = cmd ? lessonFor(sim, cmd) : momentLesson(sim, p.moment!);
    // a tutorial's command is one step (owner 2026-11-29): what it means and why now together, and the press gives it.
    // No `ok` before the press. A demo's, and a moment's (nothing to press), are two: what it means, ok, then why.
    const first = this.meaning;
    // (and a tutorial's moment, a strike or a bull, is one step too, owner 2026-11-30: what it is and why now, and one `ok`)
    if (as === 'tutorial') this.meaning = false;
    if (as === 'tutorial' && cmd && this.goalDue) {
      this.goalDue = false;
      this.goalAt = cmd; // (kept: the popup drawn again says it again)
    }
    const goal = as === 'tutorial' && cmd && cmd === this.goalAt ? `<p><i>The goal</i>${esc(goalOf(p.recording.log.mode))}</p>` : '';
    if (as === 'tutorial' && cmd) {
      for (const name of pressesFor(cmd, sim.dog as { command: string; lieSide?: number })) {
        const el = this.button(name);
        if (!el) continue;
        this.want = name;
        this.lit = el;
        el.classList.add('coach-press');
        break;
      }
    }
    const n = p.stopCount;
    const ok = this.want ? '' : '<button type="button" data-coach="ok">ok</button>';
    const count = cmd ? `${n.at} of ${n.of}` : '';
    // a command or a moment told before in this game: only why it comes now. Its first time: what it means, then (after ok) why
    const means = first ? `<p><i>${cmd ? 'In herding' : 'What it is'}</i>${esc(lesson.means)}</p>` : '';
    const why = this.meaning ? '' : `<p><i>Why now</i>${esc(lesson.why)}</p>`;
    const line = as === 'tutorial' && cmd && !this.meaning ? `<p class="do">${esc(tutorialLine(lesson.name, !!this.want))}</p>` : '';
    this.coach.className = `on ${as}`;
    this.coach.innerHTML =
      `<p class="head"><span class="cmd">${esc(lesson.name)}${lesson.keys ? `<kbd title="its key on a keyboard">${esc(lesson.keys)}</kbd>` : ''}</span><span class="n">${count}</span></p>` +
      `${goal}${means}${why}${line}` +
      (ok ? `<div class="btns">${ok}</div>` : '');
    this.placeStop();
    console.info(`[replay] stopped at tick ${this.host.session.runTick} for ${lesson.name}${cmd ? ` (${count})` : ''}${this.meaning ? ', what it means' : first ? ', what it means and why now' : ', why now'}`);
    if (as === 'tutorial') this.meaning = first; // (kept: the popup drawn again, after `take the dog` is asked, says the same)
  }

  /** `take the dog` was pressed: the popup asks whether the recorded game is to end (owner 2026-11-25). The game stays stopped. */
  private askTake(): void {
    const p = this.playback;
    if (this.asking || !p || p.state !== 'playing') return;
    const as = this.stopAt ? this.stopAs : this.host.watch();
    this.asking = true;
    this.lit?.classList.remove('coach-press');
    if (!this.stopAt) {
      // a replay has no stops: the question pauses the game itself, and lets it go again (`endAsk`)
      this.coach.className = `on ${as}`;
      this.askPaused = !this.host.isPaused();
      if (this.askPaused) this.host.togglePause();
    }
    this.coach.innerHTML =
      `<p class="head"><span class="cmd">Exit the ${esc(as)}?</span></p>` +
      `<p>It stops for good. You work the dog from here.</p>` +
      `<div class="btns"><button type="button" data-coach="back" title="go back to the ${esc(as)} (Esc)">keep watching</button><button type="button" data-coach="end" title="exit the ${esc(as)} and work the dog yourself (Enter)">take the dog</button></div>`;
    this.placeStop();
    console.info(`[replay] asked whether to end the ${as} at tick ${this.host.session.runTick}`);
  }

  /** The question is answered: back to the stop it was asked at, or, in a replay (no stop), the popup down and the game going again. */
  private endAsk(): void {
    if (this.stopAt) return this.showStop(this.stopAt, this.stopAs);
    this.asking = false;
    this.coach.classList.remove('on');
    if (this.askPaused && this.host.isPaused()) this.host.togglePause();
    this.askPaused = false;
  }

  /** `take the dog`, answered yes: the recorded game ends here and the game goes on, the player's. */
  private take(): void {
    if (!this.stopAt) this.endAsk();
    this.host.session.stopPlayback();
  }

  /** Put the popup where the dog and the sheep are not, and off the pad and a stand-off's bar, which is to be seen whole, owner 2026-11-30 (`placePopup`). The game is stopped, so they stay where they are. */
  private placeStop(): void {
    const stage = this.doc.getElementById('stage');
    if (!stage) return;
    const s = stage.getBoundingClientRect();
    const rel = (id: string): Box | null => {
      const r = this.doc.getElementById(id)?.getBoundingClientRect();
      return r && r.width > 0 && r.height > 0 ? { x: r.left - s.left, y: r.top - s.top, w: r.width, h: r.height } : null;
    };
    const avoid = ['side', 'center-stack', 'replay-bar', 'standoff', ...Object.values(SPECIAL_BUTTONS)].map(rel).filter((b): b is Box => !!b);
    const sim = this.host.session.sim as unknown as { dog: { pos: { x: number; y: number } }; sheep: { pos: { x: number; y: number } }[] };
    const sheep = sim.sheep.map((sh) => this.host.project(sh.pos.x, sh.pos.y)).filter((q): q is { x: number; y: number } => !!q && q.x >= 0 && q.x <= s.width && q.y >= 0 && q.y <= s.height);
    const at = placePopup({ w: s.width, h: s.height }, { w: this.coach.offsetWidth, h: this.coach.offsetHeight }, this.host.project(sim.dog.pos.x, sim.dog.pos.y), avoid, 10, 44, sheep);
    this.coach.style.left = `${Math.round(at.x)}px`;
    this.coach.style.top = `${Math.round(at.y)}px`;
  }

  /** The watcher answered the stop: the command is given and the game goes on (or stops at the next, if it lands on this tick too). */
  private carryOn(): void {
    const p = this.playback;
    if (!p?.opening && !p?.pending && !p?.moment) return;
    if (this.meaning && this.stopAs !== 'tutorial') {
      // the first step of a command's first time is answered: now why it comes (never in a tutorial: one step)
      this.meaning = false;
      return this.showStop(this.stopAt, this.stopAs);
    }
    if (this.stopAs === 'tutorial' && p.moment?.kind === 'bull') {
      // a tutorial's bull: its `ok` ends the tutorial, the dog is the player's, and the page says so in three flashes
      console.info(`[replay] the tutorial ends at its bull, tick ${this.host.session.runTick}: the player has the dog`);
      this.host.session.stopPlayback();
      this.syncStop(); // the popup comes down and the game goes on, the player's
      return this.handOver();
    }
    if (this.holding) this.host.hold((this.holding = false)); // first: the command is spoken as it lands
    if (p.opening) p.open();
    else p.ack();
    this.syncStop();
  }

  /**
   * A press of a pad button, a special button or a command's key (app.ts `stopped`). True: a recorded game is playing,
   * so the press goes no further: at a stop the popup took it, whether or not it was the press the tutorial waits for,
   * and between stops, or in a replay, it does nothing (the dog is taken with `take the dog`, not by a press: owner
   * 2026-11-25). False: no recorded game is playing, and the press is the player's.
   */
  press(name: string): boolean {
    const p = this.playback;
    if (this.asking) return true; // the question is up: only its own buttons answer it
    if (!p || p.state !== 'playing') return false;
    if (!this.stopAt || (!p.opening && !p.pending && !p.moment)) {
      // a recorded game is playing and nothing asks for a press: the pad is not the player's until they take the dog
      // (owner 2026-11-25). The `take the dog` button shakes, to say where that is done.
      this.takeBtn.classList.remove('nudge');
      void this.takeBtn.offsetWidth; // (restart the animation)
      this.takeBtn.classList.add('nudge');
      return true;
    }
    if (p.pending && this.want && (name === this.want || name === pressesFor(p.pending, this.host.session.sim.dog as { command: string; lieSide?: number })[0])) this.carryOn();
    else {
      // not the one: the popup shakes its last line (the button to press stays lit)
      const el = this.coach.querySelector<HTMLElement>(this.want ? '.do' : '[data-coach="ok"]');
      el?.classList.remove('nudge');
      void el?.offsetWidth; // (restart the animation)
      el?.classList.add('nudge');
    }
    return true;
  }

  /** A line for a few seconds. */
  private say(text: string): void {
    this.note = text;
    this.noteUntil = performance.now() + 6000;
  }

  /** Why the game the capture button would take cannot be captured (null: it can), and when that is asked again (performance.now() ms). */
  private why: string | null = null;
  private whyAt = 0;

  /** The game the capture button takes: the one on the page as it stands, or the player's last finished one while a recorded game plays. */
  private toCapture(): KeptRun | null {
    return this.host.session.runNow() ?? this.host.session.lastRun;
  }

  /** The game as it stands, finished or not, as a block: copied, logged and shown; or why not. */
  capture(): void {
    const run = this.toCapture();
    if (!run) return this.say('not captured: a recorded game is playing, and no game of yours has finished yet');
    const why = whyNotRecorded(run.log);
    if (why) {
      console.info(`[replay] not captured: ${why}`);
      return this.say(`not captured: this game ${why}`);
    }
    // a game on a listed game's course goes by that game's name, and is as hard as it is said to be; any other by the title it earned and its length
    const of = listedOn(this.list, run.log);
    const name = of ? of.title : captureName(this.host.earned(), run.log.mode, run.log.ticks);
    console.info(`[replay] ${JSON.stringify(recordingOf(run, '', name, of?.difficulty ?? ''))}`);
    this.showBlock((title, difficulty) => JSON.stringify(recordingOf(run, '', title, difficulty)), name, of?.difficulty ?? '', `${MODE_INFO[run.log.mode].title}, seed ${run.log.seed}, ${lengthOf(run.log.ticks)}, ${run.log.inputs.length} commands, score ${run.log.claimed.score}${run.log.claimed.finished ? '' : ', not finished'}`);
  }

  /**
   * The block in a text box under the name it will go by, which the player may change (the block carries it:
   * recording.ts `title`). Copied if the page may: a phone inside an app's web view may refuse, and then it is copied
   * by hand. A changed name is in the box at once, and `copy` copies it. Under the name, how hard the game is (owner
   * 2026-11-29): not said until the player picks one of the three, and then the block carries that too (`difficulty`).
   * `hard`: the one picked as it opens, a listed game's own when the game is on its course; none otherwise.
   */
  private showBlock(block: (title: string, difficulty: string) => string, name: string, hard: string, what: string): void {
    const doc = this.doc;
    const first = (DIFFICULTIES as readonly string[]).includes(hard) ? hard : ''; // (none, or none the popup knows: not said)
    doc.getElementById('replay-pop')?.remove();
    const pop = doc.createElement('div');
    pop.id = 'replay-pop';
    pop.innerHTML = `<div class="box" role="dialog" aria-modal="true" aria-label="captured game"><p class="what"><b>captured:</b> ${esc(what)}</p>
      <label class="name"><span>name</span><input type="text" maxlength="80" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="the game's name" /></label>
      <div class="name hard" role="radiogroup" aria-label="how hard the game is"><span>difficulty</span>${['', ...DIFFICULTIES].map((d) => `<label><input type="radio" name="replay-pop-hard" value="${d}"${d === first ? ' checked' : ''} />${d || 'not said'}</label>`).join('')}</div>
      <textarea readonly spellcheck="false" aria-label="the recording"></textarea>
      <p class="state" aria-live="polite"></p>
      <div class="btns"><button type="button" id="replay-pop-close">close</button><button type="button" id="replay-pop-copy">copy</button></div></div>`;
    doc.body.appendChild(pop);
    const out = pop.querySelector('textarea')!;
    const state = pop.querySelector<HTMLElement>('.state')!;
    const named = pop.querySelector<HTMLInputElement>('input[type=text]')!;
    const radios = [...pop.querySelectorAll<HTMLInputElement>('.hard input')];
    const picked = () => radios.find((r) => r.checked)?.value ?? '';
    named.value = name;
    out.value = block(name, picked());
    const changed = (said: string) => {
      out.value = block(named.value.trim() ? named.value : name, picked()); // (an emptied box: the name it was offered)
      state.textContent = said;
      state.classList.remove('bad');
    };
    named.addEventListener('input', () => changed('renamed: press copy'));
    for (const r of radios) {
      r.addEventListener('change', () => changed(picked() ? `${picked()}: press copy` : 'no difficulty said: press copy'));
      for (const type of ['keydown', 'keyup'] as const) r.addEventListener(type, (ev) => ev.stopPropagation()); // the page's keys are commands to the dog
    }
    named.addEventListener('keydown', (ev) => {
      ev.stopPropagation(); // the page's keys are commands to the dog
      if (ev.key === 'Enter') copy();
    });
    named.addEventListener('keyup', (ev) => ev.stopPropagation());
    const copy = () =>
      void copyBox(out, doc).then((ok) => {
        state.textContent = ok ? 'copied to the clipboard: paste it to Claude Code' : 'not copied: press and hold the text, select all, copy';
        state.classList.toggle('bad', !ok);
      });
    pop.querySelector('#replay-pop-copy')!.addEventListener('click', copy);
    pop.querySelector('#replay-pop-close')!.addEventListener('click', () => pop.remove());
    copy(); // inside the tap that asked for it
  }

  /** Once per rendered frame: the button's state and the line. */
  frame(): void {
    const sound = this.bar.contains(this.doc.getElementById('mute-btn')); // the upright page: the bar stays, for the sound button
    const empty = !sound && !this.host.on() && this.takeBtn.hidden; // no capture button either
    if (this.bar.hidden !== empty) this.bar.hidden = empty;
    if (!this.host.on() && !this.playback && !this.stopAt && !this.sayHtml) return; // (a first visit's tutorial plays with replay mode off)
    const s = this.host.session;
    const now = performance.now();
    if (now >= this.whyAt) { // twice a second: asking compares every param
      this.whyAt = now + 500;
      const marks = s.runMarks() ?? s.lastRun?.log; // the game `capture` would take; the button is never disabled (owner 2026-11-27)
      this.why = marks ? whyNotRecorded(marks) : null;
    }
    const why = this.why;
    this.captureBtn.classList.toggle('no', !!why);
    const title = why ? `this game cannot be captured: it ${why}` : 'capture: copy the game as it stands, finished or not, to paste to Claude Code';
    if (this.captureBtn.title !== title) this.captureBtn.title = title;

    const p = this.playback;
    if (p && p.state !== 'playing' && s.playbackRun !== s.sim.run) this.playback = null; // a new run began: the verdict was the last one's
    this.syncStop();
    const out = !!this.playback && this.playback.state === 'playing' && !this.lesson; // a recorded game plays: the bar has its way out (a tutorial has none)
    if (this.takeBtn.hidden === out) this.takeBtn.hidden = !out;
    let html = '';
    if (this.note && performance.now() < this.noteUntil) html = esc(this.note);
    else if (this.playback) {
      const q = this.playback;
      const t = esc(this.title);
      if (q.state === 'playing') html = `<b>${q.stops && stopsAs(this.host.watch()) ? this.host.watch().toUpperCase() : 'WATCH'}</b>${t} <span class="t">${lengthOf(q.ticks)} / ${lengthOf(q.recording.log.ticks)}</span>`;
      else if (q.state === 'exact') html = `<b class="ok">replayed exactly</b>${t}`;
      else if (q.state === 'differs') html = `<b class="bad">DID NOT replay exactly</b>${t} <span class="t">${esc(q.endedAt)} ≠ ${esc(q.recording.fingerprint)}</span>`;
    }
    if (html !== this.sayHtml) {
      this.sayHtml = html;
      this.sayEl.innerHTML = html;
      this.sayEl.classList.toggle('on', html !== '');
    }
  }
}
