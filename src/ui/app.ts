import { KIND_HEX, WOOL_HEX } from '../game/sheep-kinds';
import * as THREE from 'three';
import type { AudioSim } from '../game/audio/rules';
import { SheepAudio } from '../game/audio/sheep-audio';
import type { Game } from '../game/game';
import { DOG_PICK } from '../game/view';
import { MODE_INFO, MODE_TARGET, MODES, PAGE_2D, PAGE_KEY, type Mode } from '../game/modes';
import { Session } from '../game/session';
import { SETTINGS, SPECIAL_KINDS } from '../game/sim';
import { sound } from '../game/sound';
import { CAM_HINTS, CAMS, isCam, type CamMode } from '../game/view/camera';
import { keyCommand, litFor, pressureOf, REFUSED, specialsOffered } from './controls';
import { DemoUI } from './demo';
import { arcadeLevel, arcadePress, commandLabel, esc, flavorOf, fmt, hotkey, padCommand, stressBar } from './format';
import { PadUI, type SpecialId } from './pad';
import { padsOffered, UPRIGHT_QUERY, type Host } from './host';
import { browserStorage, type KV } from './records';
import { ScoreUI } from './score';
import { SettingsUI, type Quality, type Watch } from './settings';
import { SheepCard, sheepCardHtml } from './sheep-card';
import type { ReplayUI } from './replay';
import { Rng } from '../core/rng';
import { EGG_NAME, EGG_PARAMS, eggIgnores, eggRuns, type Egg } from './eggs';
import { DAILY_GAMES, type Daily, type DailyGame } from '../game/daily';
import { BOARD_FULL, LIBRARY_TOP, type Board, type BoardOf, type DayRun, type LibraryStandings, type RunPlaced, type Streak } from '../game/day-run';
import { BOARD_SAID, BOARDS_SAID, type BoardSlide, BoardUI, TROPHY_TITLE } from './board';
import { courseKey, CourseBests, LibraryUI } from './library';
import type { RunLog } from '../game/runlog';
import { DayGate, GATE_WHY, gateState, scoredDay, type GateState } from './day-gate';
import { DayRunSender } from './day-run';
import { PLAY_SAID, ReadyUI } from './ready';
import { JoinUI } from './join';
import { PlayedUI, streakSaid, WATCH_SAID } from './played';
import { libraryPlaceSaid, placeSaid } from './result';
import { PRACTICE_SAID, PracticeUI } from './practice';
import { TUTORIALS_AFTER_MS, TutorialsUI } from './tutorials';
import { FIRST_TUTORIAL, WelcomeUI } from './welcome';
import { RAM_HELP_KEY, StandoffIntroUI } from './standoff-intro';
import { NIP, VoiceMark, VoiceUI, voiceCommand } from './voice';
import { RunHistory } from './run-history';
import { TalkUI } from './talk';
import { FRIENDS, FRIENDS_SHOWN } from '../game/sim/friends';
import { rankName } from '../game/rank';
import { friendPos, handlerPos } from '../game/view/actors';
import { HANDLER_HEIGHT } from '../game/view/models';
import { openSheepGuide } from './sheep-guide';

/**
 * The page around the canvas (web/sheep/3d*.html §3 INPUT + the HUD bits of §2): the command pad
 * (buttons and keys), heel nip, battle stations (assault), pause, the centre stack (settings
 * drawer, capture, reseed, mute, settings, demo, the cameras, overlays), the drawer (seed,
 * reset, layout, debug HUD, herd and obstacle sliders, the assault's status), the flock-stress
 * bar, the score UI, the demo UI and the start menu (web/sheep/index.html).
 */
const $ = <T extends HTMLElement = HTMLElement>(doc: Document, id: string) => {
  const el = doc.getElementById(id);
  if (!el) throw new Error(`index.html has no #${id}`);
  return el as T;
};

/** A seed for a brand-new course: not game randomness, so it comes from the platform, not the sim's PRNG. */
export function freshSeed(): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return (a[0] ?? 0) % 1_000_000;
}

const setting = (key: string) => SETTINGS.find((e: { key: string }) => e.key === key) as { min: number; max: number; step: number };

/** How long after the dog is home from today's run the leader boards open by themselves. */
export const BOARDS_AFTER_MS = 1500;

export class App {
  readonly score: ScoreUI;
  readonly pad: PadUI;
  readonly demo: DemoUI;
  /** The recorded games (replay.ts): the game library button's popup, and replay mode's capture button. Null until it has loaded: its code and the recordings are a chunk of their own. */
  private replay: ReplayUI | null = null;
  private replayLoad: Promise<ReplayUI | null> | null = null;
  /** The host lets this player see diagnostics (host.ts `mayDiagnose`): until it says so, replay mode counts as off, whatever was kept. */
  private diagnostics = false;
  private readonly modes: readonly Mode[];
  /** The game's sound (src/game/audio/): Jason's prototype rules. */
  readonly sound: SheepAudio;
  /** The gear's popup and the speaker button: sound, the command pad, graphics, the phone's full screen and vibration. */
  readonly settings: SettingsUI;
  private readonly camButtons: HTMLButtonElement[];
  private readonly s: Session;
  private fps = 0;
  private fpsAcc = 0;
  private fpsFrames = 0;
  private startOpen = false;
  /** The page is laid out upright (a host that holds it so, or a phone held upright: src/ui/host.ts, game.css `html.upright`). */
  private upright = false;
  private welcomed = false;
  /** The run on the field has finished: the pad is off and under its two buttons (`setOver`). */
  private over = false;
  /** The player's last ten games, kept on the device (run-history.ts), and the last one put in it. */
  private readonly runs: RunHistory;
  private runKept: unknown = null;
  /** The player's best time on each course, and the trophy button's popup that shows them (library.ts). */
  private readonly bests: CourseBests;
  private readonly library: LibraryUI;
  /** The tutorials button's popup (tutorials.ts): the recorded games that are tutorials, each with `start tutorial`. */
  private readonly tutorials: TutorialsUI;
  /** The `+` button's popup, the easter egg being played (eggs.ts) and what its dog draws his answers from. */
  private egg: Egg | null = null;
  private corgi: Rng | null = null;
  private readonly overWatch: HTMLButtonElement;
  private overTitle: HTMLElement | null = null;
  private overTotal: HTMLElement | null = null;
  private overScore: HTMLButtonElement | null = null;
  /** The long Easy / Lie Down buttons say only their own name, whatever variant they send. */
  private sayAs: string | null = null;
  /** The finished run whose call-off (`setOver`) has been said: no command is said or flashed for it again. */
  private calledOff: unknown = null;
  /** Sheep in the pen at the last frame: one more is a buzz on a phone. */
  private pennedSeen = 0;
  /** The stand-off game's phase last frame ('' between games), and whether this nip's squeal has been played. */
  private soPhase = '';
  private soSquealed = false;
  private soStompAt = -1;
  /** A ram's stand-off is the player's own (not a recorded game's): every button but the nip is off (owner 2026-11-28; game.css `body.so-on`). */
  private soOn = false;
  /** This stand-off's first bar has been seen: its count (standoff-intro.ts) is given once, not for a bar after a stomp. */
  private soMet = false;
  /** The count before a stand-off, and the first one's card. */
  private readonly soIntro: StandoffIntroUI;
  /** The card was shown since the page loaded (the fallback when storage is refused). */
  private ramHelped = false;
  /** The picked sheep's attributes, while paused (sheep-card.ts). */
  private readonly sheepCard: SheepCard;
  /** What the gate friends and the shepherd say to each other (talk.ts). */
  private readonly talk: TalkUI;
  /** The day's scored run (plan M5): tells the host when it begins, as it goes and when it ends. */
  private readonly dayRunSender: DayRunSender;
  /** A library game's scored run (plan M21): one a day on each game. Since 2026-11-29 (owner) it is begun by `play` under the game's board in the trophy button's popup (`openBoards`), never by the library, whose `practice` no board takes. */
  private readonly libRunSender: DayRunSender<string>;
  /** The player's standings on the library's boards, as the host last answered; null: it has none (the website). */
  private libStandings: LibraryStandings | null = null;
  /** The standings have been asked for on this page load: only the first ask may settle a run closed mid-way. */
  private libAsked = false;
  /** The run that is a library game's scored one, from its first input. */
  private libRun: unknown = null;

  constructor(
    private readonly doc: Document,
    private readonly game: Game,
    /** What only the page's renderer can do (src/main.ts). */
    page: { setQuality(quality: Quality): void },
    /** What the game's surroundings decide (src/ui/host.ts): the website's values, or what Reddit changed. */
    host: Host,
    /** The page's storage: the device's, with what the host kept for the player laid over it (src/ui/saved.ts, plan M15). */
    private readonly kv: KV | null = browserStorage(),
  ) {
    const session = game.session;
    this.s = session;
    this.modes = host.modes;
    this.dayFirst = host.dayFirst;
    this.startMenu = host.startMenu;
    this.askBoard = host.board;
    this.askBoardRun = host.boardRun;
    this.askStreak = host.streak;
    this.logIn = host.logIn;
    // the day's run, once the player has said they are ready, is the scored run; a recorded game played back is nobody's
    this.dayRunSender = new DayRunSender(session, host, () => scoredDay(this.gate, { mode: session.mode, seed: session.seed, sheep: session.flock, playing: session.playing, playbackRun: session.playbackRun, run: session.sim.run }, this.dayHeld));
    // a library game's scored run (plan M21): a game of the player's own on a recorded game's course, begun by its
    // `play`, on a game whose board the host has, while today's run on it is unspent. The server has the last word
    this.libRunSender = new DayRunSender<string>(
      session,
      { runStart: host.libraryStart, runCheckpoint: host.libraryCheckpoint, runEnd: host.libraryEnd },
      () => {
        const b = this.bench;
        const all = this.libStandings;
        if (!b?.scored || !b.game || !all || all.loggedOut || this.gate.pending || session.playing || session.playbackRun === session.sim.run) return null;
        const st = all.games[b.game];
        if (!st || st.today) return null;
        return b.mode === session.mode && b.seed === session.seed && b.upright === session.upright && b.flock === session.flock ? b.game : null;
      },
      (game) => `library ${game}`,
    );
    this.libRunSender.onStart = (game) => {
      this.libRun = session.sim.run;
      const st = this.libStandings?.games[game];
      if (st) Object.assign(st, { today: true, score: null, rank: null }); // the run before it stands no longer
    };
    doc.addEventListener('visibilitychange', () => {
      if (doc.visibilityState !== 'hidden') return;
      this.dayRunSender.hidden();
      this.libRunSender.hidden();
    });
    this.upright = session.upright;
    this.camButtons = Array.from(doc.querySelectorAll<HTMLButtonElement>('#cam-group button[data-cam]'));
    const stage = $(doc, 'stage');
    this.gate = new DayGate(kv, host.dayFirst);

    this.soIntro = new StandoffIntroUI(doc, stage, {
      isPaused: () => session.paused,
      flipPause: () => this.flipPause(),
      seen: () => {
        if (this.ramHelped) return true;
        try {
          return !!kv?.getItem(RAM_HELP_KEY);
        } catch {
          return false; // storage refused: once per page load
        }
      },
      see: () => {
        this.ramHelped = true;
        try {
          kv?.setItem(RAM_HELP_KEY, '1');
        } catch {
          /* storage refused */
        }
      },
      buzz: (ms) => this.settings.buzz(ms),
    });
    // the pad UI first: its command flash goes in the centre stack above the score banners
    this.runs = new RunHistory(kv);
    this.bests = new CourseBests(kv);
    this.library = new LibraryUI(doc, this.bests, { params: () => session.params as Record<string, unknown>, isPaused: () => session.paused, togglePause: () => this.togglePause(), playAs: (game, as) => this.replay?.playAs(game, as), rank: (log, score) => this.rankOn(log, score), watch: (run, title) => { const no = this.replay?.watchRun(run, title); if (no) console.info(`[ui] best run not watched: ${no}`); }, begin: (egg) => this.beginNew(egg), dayFirst: () => this.gate.pending, standings: () => this.askStandings(host), watchTop: (game, rank, name, go) => this.watchBoardRun({ game: game.id }, rank, name, `${name} on ${game.title}`, go) });
    this.tutorials = new TutorialsUI(doc, { isPaused: () => session.paused, togglePause: () => this.togglePause(), start: (game) => { const no = this.replay ? this.replay.playTutorial(game) : 'no tutorial on this page'; if (no) console.info(`[ui] tutorial not played: ${no}`); else this.lesson = 'again'; }, closed: () => this.tutorialsClosed() });
    this.pad = new PadUI(doc, kv, padsOffered(host.pad), { home: () => (host.startMenu ? this.openStart() : doc.getElementById('diag-btn')?.click()), isPaused: () => session.paused, togglePause: () => this.togglePause(), assault: () => session.mode === 'assault', target: () => !!MODE_TARGET[session.mode], rams: () => (session.sim as unknown as { sheep: { kind: string }[] }).sheep.some((sh) => sh.kind === 'ram') });
    this.score = new ScoreUI(
      {
        stage,
        card: $(doc, 'card'),
        banners: $(doc, 'center-stack'),
        project: (x, y) => game.view.project(x, y, stage.clientWidth, stage.clientHeight),
        sim: () => session.sim,
        params: () => session.params,
        demoRun: () => session.demoRun,
        // where the day's run comes first, a watched last run ends on its result as it stood: no second count-up (owner 2026-11-27)
        still: () => host.dayFirst && !!this.replay?.watchingLast,
        result: (title, total, done) => this.showResult(title, total, done),
        setSeed: (seed) => this.setSeed(seed),
        newCourse: () => this.setSeed(freshSeed()),
        // the end card's replay always hard-resets the camera to the default orbit view (owner 2026-11-18)
        restart: () => {
          this.restartRun();
          game.view.rig.set(this.homeCam);
          game.view.startIntro();
        },
      },
      PAGE_KEY[session.mode],
    );
    game.view.flash = (s) => this.score.flash(s);
    // every command reaches the dog through sim.setCommand — the player's and the demo handler's alike
    // world sounds pan with their screen side and get quieter, duller and more reverberant with
    // distance from the camera (the prototype's setProjector / setDistance, at 10 above the ground)
    const pv = new THREE.Vector3();
    const camera = game.view.camera;
    this.sound = new SheepAudio({
      sim: () => session.sim as unknown as AudioSim, // read only
      screenSide: (x, y) => pv.set(x, 10, y).project(camera).x,
      cameraDistance: (x, y) => camera.position.distanceTo(pv.set(x, 10, y)),
      seed: session.seed,
      gameAudio: sound,
    });
    this.sound.unlockOn(window);
    this.settings = new SettingsUI(doc, kv, { setLevels: (levels) => this.sound.setLevels(levels), setQuality: page.setQuality, pad: () => this.pad.id, pads: () => this.pad.offered, setPad: (id) => this.pad.setPad(id), voice: () => this.voice !== null, setVoice: (on) => void this.voice?.setOn(on) });
    // voice commands (docs/plan-voice.md): where the host offers them. Nothing is fetched and no microphone asked for until the switch is on
    this.voice = host.voice ? new VoiceUI(doc, window, { heard: (said) => this.heard(said), state: (s) => (this.settings.showVoice(s), voiceMark?.show(s)) }) : null;
    const voiceMark = this.voice ? new VoiceMark(doc, $(doc, 'stage'), window) : null;
    if (this.voice && this.settings.prefs.listen) {
      // switched on at an earlier visit: it starts with the first tap or key, never as the page loads (a microphone asked for by nobody)
      const start = (): void => {
        window.removeEventListener('pointerdown', start, true);
        window.removeEventListener('keydown', start, true);
        void this.voice?.setOn(true);
      };
      window.addEventListener('pointerdown', start, true);
      window.addEventListener('keydown', start, true);
    }
    session.onStrike((_sim, reason, counted) => {
      this.sound.strike(reason, counted);
      if (counted) this.settings.buzz([70, 50, 70]);
    });
    session.onCommand((sim, cmd, opts) => {
      const quiet = cmd === 'that_ll_do' && sim.run.t < 0.05; // the recall a new course starts with is nobody's command
      if (quiet) return;
      if (cmd === 'run_off' && this.sayAs === null) return; // an easter egg's dog on a run of his own (`frame`): nobody asked for it, nobody says it
      if ((sim.run as { finished?: boolean }).finished) {
        // a game that is over is called off once (owner 2026-11-25: "that'll do" was heard twice at a replay's end)
        if (this.calledOff === sim.run) return;
        this.calledOff = sim.run;
      }
      const said = this.sayAs ?? commandLabel(sim.dog.command, cmd, opts);
      this.pad.flash(said);
      if (!this.byVoice) this.sound.command(said); // the shepherd says it; not when the player just did (`heard`)
    });
    this.demo = new DemoUI(doc, session, kv);
    this.pad.addControlsButton(); // after `demo`, in the same row
    // allow capture (once replay mode): the switch in the diagnostics popup (index.html), kept with the settings
    const replaySwitch = doc.querySelector<HTMLInputElement>('#diag-replay');
    if (replaySwitch) {
      replaySwitch.checked = this.settings.prefs.allowCapture;
      replaySwitch.addEventListener('change', () => {
        this.settings.setAllowCapture(replaySwitch.checked);
        this.syncReplay();
      });
    }
    this.syncReplay();
    // a game's end (owner 2026-11-25): over the pad, which is off until the next game, what to do next
    const overPad = doc.createElement('div');
    overPad.id = 'over-pad';
    overPad.innerHTML =
      '<div class="over-acts"><button type="button" id="over-new" title="a brand-new random course">new run</button><button type="button" id="over-repeat" title="play this same course again">repeat last run</button><button type="button" id="over-watch">watch last run</button></div>' +
      '<div class="over-result"><div id="over-title"></div><div id="over-cause" hidden></div><div id="over-total"></div><div id="over-day" hidden><span class="place" hidden></span><span class="streak" hidden></span><span class="practice" hidden></span><button type="button" id="over-login" hidden></button></div><div id="over-join" hidden><button type="button"></button></div><div id="over-bench" hidden><span>par</span><span><b></b><i></i></span></div><button type="button" id="over-score" title="show the scoring for the run you just finished">scoring detail</button></div>';
    this.overTitle = overPad.querySelector<HTMLElement>('#over-title')!;
    this.overTotal = overPad.querySelector<HTMLElement>('#over-total')!;
    this.overScore = overPad.querySelector<HTMLButtonElement>('#over-score')!;
    this.overScore.disabled = true; // until a score has been counted up (`showResult`)
    $(doc, 'controls').appendChild(overPad);
    this.overWatch = overPad.querySelector<HTMLButtonElement>('#over-watch')!;
    this.overNew = overPad.querySelector<HTMLButtonElement>('#over-new')!;
    this.overNew.addEventListener('click', () => (this.gate.pending ? this.startDay() : this.setSeed(freshSeed())));
    overPad.querySelector('#over-repeat')!.addEventListener('click', () => {
      this.restartRun(); // the same course again, from the home camera (as the card's replay button did)
      game.view.rig.set(this.homeCam);
      game.view.startIntro();
    });
    // `join the community` (plan M13): a button of its own under the result, where the host offers it
    this.joinUI = new JoinUI(overPad.querySelector<HTMLElement>('#over-join')!, host);
    // a practice run of a visitor who is not logged in (plan M14): the login, under the score
    overPad.querySelector('#over-login')!.addEventListener('click', () => {
      console.info('[ui] end overlay: log in asked');
      this.logIn();
    });
    // the scoring card, which opens only from here (owner 2026-11-25)
    overPad.querySelector('#over-score')!.addEventListener('click', () => this.score.reopen());
    this.overWatch.addEventListener('click', () => {
      const no = this.replay ? this.replay.watchLast() : 'not loaded yet';
      if (no) console.info(`[ui] last run not watched: ${no}`);
    });
    void this.loadReplay(); // the recorded games are every player's (owner 2026-11-25)

    // ---- the pad -----------------------------------------------------------------------------------
    // one listener for whichever pad is laid out (pad.ts rebuilds the grid when the player switches)
    $(doc, 'controls').addEventListener('click', (ev) => {
      const b = (ev.target as HTMLElement).closest<HTMLElement>('button[data-cmd]');
      if (b) this.issue(b.dataset.cmd!, flavorOf(ev));
    });
    // the nip button answers on the press, not the release: in the stand-off game it is a timing press
    this.pad.nipBtn.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      this.heelNip();
    });
    this.pad.takeThisBtn.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      this.takeThis();
    });
    this.pad.bigPauseBtn.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      this.pressPause();
    });
    this.pad.leaveItBtn.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      this.leaveIt();
    });
    this.pad.takeTheseBtn.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      this.takeThese(0);
    });
    this.pad.takeThoseBtn.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      this.takeThese(1);
    });
    this.pad.getInBtn.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      this.getIn();
    });
    this.pad.leaveTheseBtn.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      this.leaveThese();
    });
    // the golden ewe's turn is a timing press too
    this.pad.turnBtn.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      this.turn();
    });
    // the stand-off game: the whole panel is the button, and it answers on the press, not the release (it is a timing game)
    $(doc, 'standoff').addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      this.heelNip();
    });
    $(doc, 'pause-btn').addEventListener('click', () => this.pressSlot());
    $(doc, 'recall-btn').addEventListener('click', (ev) => {
      (ev.currentTarget as HTMLElement).blur();
      this.issue('that_ll_do');
    });

    // ---- paused: a click on a sheep or on the dog opens its card (a drag is still the camera's) ----------------
    this.sheepCard = new SheepCard(stage, {
      sim: () => session.sim,
      project: (x, y) => game.view.project(x, y, stage.clientWidth, stage.clientHeight),
      where: (sheep) => game.view.sheepAt(sheep),
      onSelect: (sheep) => (game.view.selected = sheep),
    });
    this.talk = new TalkUI(stage);
    const canvas = $(doc, 'game');
    let press: { x: number; y: number; id: number } | null = null;
    canvas.addEventListener('pointerdown', (ev) => {
      press = ev.isPrimary && ev.button === 0 ? { x: ev.clientX, y: ev.clientY, id: ev.pointerId } : null; // a second finger is a pinch
    });
    canvas.addEventListener('pointerup', (ev) => {
      const from = press;
      press = null;
      if (!from || from.id !== ev.pointerId || !session.paused || this.startOpen || this.soIntro.on) return;
      if (Math.hypot(ev.clientX - from.x, ev.clientY - from.y) > 8) return; // a drag
      const r = canvas.getBoundingClientRect();
      const i = game.view.pickSheep(((ev.clientX - r.left) / r.width) * 2 - 1, 1 - ((ev.clientY - r.top) / r.height) * 2, ev.pointerType === 'mouse' ? 6 : 20, r.height);
      if (i === DOG_PICK) this.sheepCard.open('dog');
      else if (i >= 0) this.sheepCard.open(i);
      else this.sheepCard.close();
    });
    canvas.addEventListener('pointercancel', () => (press = null));

    // ---- centre stack + drawer --------------------------------------------------------------------
    $(doc, 'sheep-btn').addEventListener('click', (ev) => {
      (ev.currentTarget as HTMLElement).blur();
      if (this.lessonOn) return;
      // the library (owner 2026-11-27: it was the trophy button's): every recorded game with its own result, the player's best, and analysis, demo, watch and play
      void this.loadReplay().then((replay) => replay && this.library.open(replay.library()));
    });
    $(doc, 'tutorials-btn').addEventListener('click', (ev) => {
      (ev.currentTarget as HTMLElement).blur();
      // the tutorials (owner 2026-11-29): the recorded games the list calls a tutorial, which the library does not show
      void this.loadReplay().then((replay) => replay && this.tutorials.open(replay.tutorials()));
    });
    // the day's board (owner 2026-11-27): the best ten runs of the day, where the host has a day; off where it has none (`setDaily`)
    this.boardsHost = host;
    this.boardPop = new BoardUI(doc, { isPaused: () => session.paused, togglePause: () => this.togglePause() });
    this.syncTrophy();
    $(doc, 'trophy-btn').addEventListener('click', (ev) => {
      (ev.currentTarget as HTMLElement).blur();
      if (!this.lessonOn) this.openBoards();
    });
    $(doc, 'drawer-btn').addEventListener('click', () => this.toggleDrawer());
    $(doc, 'capture-btn').addEventListener('click', () => this.capture());
    for (const b of this.camButtons)
      b.addEventListener('click', () => {
        game.view.rig.set(b.dataset.cam as CamMode);
        b.blur();
      });
    const overlayBtn = $(doc, 'overlay-btn');
    overlayBtn.classList.add('active');
    overlayBtn.addEventListener('click', () => {
      this.toggleOverlays();
      overlayBtn.blur();
    });
    game.view.rig.onChange((mode) => {
      for (const b of this.camButtons) b.classList.toggle('active', b.dataset.cam === mode);
      this.syncHint();
      doc.body.dataset.cam = mode;
    });
    // the stack's two groups go into one bar, which game.css lays out as one row of icon buttons, the same on the
    // landscape page as on the upright page (owner 2026-11-25)
    $(doc, 'cam-bar').append(...[doc.querySelector('#center-stack .sys'), doc.querySelector('#center-stack .aux')].filter((el): el is Element => !!el));
    const seedInput = $<HTMLInputElement>(doc, 'seed-input');
    seedInput.addEventListener('change', () => {
      const v = parseInt(seedInput.value, 10);
      if (Number.isFinite(v) && v >= 0 && v >>> 0 !== session.seed) this.setSeed(v);
      else seedInput.value = String(session.seed);
    });
    seedInput.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === 'Escape') seedInput.blur();
    });
    $(doc, 'reset-btn').addEventListener('click', () => this.restartRun());
    $(doc, 'home-link').addEventListener('click', () => this.openStart());
    if (!host.startMenu) {
      // no start menu to go to: the home button is the way to diagnostics, for a player who may see them (`setDiagnostics`)
      $(doc, 'home-link').hidden = true;
      this.pad.menuBtn.hidden = true;
      this.pad.menuBtn.title = 'diagnostics';
      this.pad.menuBtn.setAttribute('aria-label', 'diagnostics');
    }
    this.welcome = new WelcomeUI(doc, { isPaused: () => session.paused, togglePause: () => this.togglePause(), tutorial: () => this.firstTutorial(), play: () => this.releaseDay() });
    this.ready = new ReadyUI(doc, { play: () => this.releaseDay(), tutorial: () => this.watchFirst() });
    this.playedPop = new PlayedUI(doc, { play: () => this.releasePlayed(), logIn: () => this.logIn() });
    this.practicePop = new PracticeUI(doc, { logIn: () => this.logIn(), play: () => this.releasePractice() });
    const herd = $<HTMLInputElement>(doc, 'herd-size');
    const herdOut = $(doc, 'herd-size-out');
    const hs = setting('sheepCount');
    Object.assign(herd, { min: String(hs.min), max: String(hs.max), step: String(hs.step) });
    herd.addEventListener('input', () => (herdOut.textContent = herd.value));
    herd.addEventListener('change', () => {
      session.params.sheepCount = parseInt(herd.value, 10);
      session.respawn();
      game.view.startIntro();
    });
    const obst = $<HTMLInputElement>(doc, 'obst-freq');
    const os = setting('obstacleFreq');
    Object.assign(obst, { min: String(os.min), max: String(os.max), step: String(os.step) });
    obst.addEventListener('input', () => ($(doc, 'obst-freq-out').textContent = obst.value));
    obst.addEventListener('change', () => {
      session.params.obstacleFreq = parseInt(obst.value, 10);
      session.params.obstacleRandom = false;
      session.respawn();
      obst.blur();
    });

    // ---- keys ------------------------------------------------------------------------------------
    window.addEventListener('keydown', (ev) => this.onKeyCapture(ev), true);
    window.addEventListener('keydown', (ev) => this.onKey(ev));
    // space is the special action (special()): its release must not also click whichever button was clicked last and still has the focus
    window.addEventListener('keyup', (ev) => {
      const t = ev.target as HTMLElement | null;
      if (ev.key === ' ' && !this.startOpen && !this.pad.controlsOpen && !(t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.closest('#settings-pop')))) ev.preventDefault();
    });

    // ---- start menu ------------------------------------------------------------------------------
    const menu = $(doc, 'start-menu');
    const card = (m: Mode): string =>
      `<button type="button" class="card ${m}${MODE_INFO[m].soon ? ' soon' : ''}" data-mode="${m}"${MODE_INFO[m].soon ? ' disabled' : ''}><div class="icon">${MODE_INFO[m].icon}</div><h2>${esc(MODE_INFO[m].title)}</h2>` +
      `<p>${esc(MODE_INFO[m].blurb)}</p><div class="go">${esc(MODE_INFO[m].go)}</div></button>`;
    // Pasture on top; the rest below it under `more games`, on cards of the same size (owner 2026-11-30; what is not playable yet goes last),
    // and after them the 2D page's card, a link to the original canvas page the build ships beside this one
    const page2d = `<a class="card page-2d" href="${PAGE_2D.href}"><div class="icon">${PAGE_2D.icon}</div><h2>${esc(PAGE_2D.title)}</h2><p>${esc(PAGE_2D.blurb)}</p><div class="go">${esc(PAGE_2D.go)}</div></a>`;
    const offered = MODES.filter((m) => host.modes.includes(m)); // the host's games (Reddit has only the two main ones), in the menu's order
    const more = offered.filter((m) => !MODE_INFO[m].main);
    menu.querySelector<HTMLElement>('.more-title')!.hidden = more.length === 0;
    menu.querySelector('.versions')!.innerHTML = offered.filter((m) => MODE_INFO[m].main).map(card).join('');
    menu.querySelector('.more')!.innerHTML = [...more.filter((m) => !MODE_INFO[m].soon), ...more.filter((m) => MODE_INFO[m].soon)].map(card).join('') + page2d;
    menu.addEventListener('click', (ev) => {
      const b = (ev.target as HTMLElement).closest<HTMLElement>('button[data-mode]');
      if (b && !MODE_INFO[b.dataset.mode as Mode].soon) this.startMode(b.dataset.mode as Mode);
    });

    // not where the page cannot go full screen (Reddit's web view)
    if (host.fullscreen) this.fullscreenOnTouch();
    this.watchLayout(host.upright === 'always');
    this.syncMode();
    this.issue(session.sim.dog.command);
  }

  /** The start menu is up (the game behind it holds still). */
  get menuOpen(): boolean {
    return this.startOpen;
  }

  openStart(): void {
    this.startOpen = true;
    $(this.doc, 'start-menu').hidden = false;
    this.doc.body.classList.add('start-open');
    this.sound.setHeld('menu', true); // no sound behind the start menu
    this.doc.querySelector<HTMLButtonElement>(`#start-menu button[data-mode="${this.s.mode}"]:not(:disabled)`)?.focus();
    console.info('[ui] start menu');
  }

  /** The day's course, where the host has one (host.ts `daily`; main.ts hands it over before the first game begins), and the player's attempt at it where a server says (`dayRun`). */
  private daily: Daily | null = null;
  /** The daily games whose day's course has been laid on this page load: each is laid once, the first time its game is picked. */
  private readonly dailyLaid = new Set<DailyGame>();

  /** The trophy button's popup: the day's best ten runs (board.ts). */
  private readonly boardPop: BoardUI;

  /** The trophy button shows the day's board, so it is off where there is no day (the website; owner 2026-11-27). */
  private syncTrophy(): void {
    const b = $(this.doc, 'trophy-btn') as HTMLButtonElement;
    b.disabled = !this.daily;
    b.title = this.daily ? TROPHY_TITLE.on : TROPHY_TITLE.off;
    b.setAttribute('aria-label', "today's board");
  }

  setDaily(daily: Daily | null, dayRun: DayRun | null = null): void {
    this.daily = daily;
    this.syncTrophy();
    // a visitor who is not logged in (plan M14) has no attempt: all of it is practice, and nothing is held back
    this.loggedOut = this.dayFirst && !!daily && dayRun?.state === 'logged-out';
    this.gate.setDaily(daily, dayRun && !this.loggedOut ? dayRun.state === 'spent' : null, this.loggedOut);
    this.played = this.dayFirst && daily && dayRun?.state === 'spent' ? dayRun : null;
    if (this.loggedOut) console.info(`[daily] day ${daily?.day}: not logged in, so every run is practice and nothing is held back`);
    else if (daily && dayRun) console.info(`[daily] day ${daily.day}: the server says the scored run is ${dayRun.state}${dayRun.score === undefined ? '' : `, score ${dayRun.score}`}`);
    if (this.gate.pending) console.info(`[daily] day ${daily?.day}: the day's run comes first`);
    if (daily) console.info(`[daily] day ${daily.day}: pasture seed ${daily.pasture.seed}, ${daily.pasture.sheep} sheep`);
  }

  /** The day's course of `mode`, the first time it is asked for; after that, and for a game that is not a daily, nothing. */
  private dailyOnce(mode: Mode): { seed: number; sheep: number } | null {
    const game = DAILY_GAMES.find((g) => g === mode);
    if (!this.daily || !game || this.dailyLaid.has(game)) return null;
    this.dailyLaid.add(game);
    return this.daily[game];
  }

  /**
   * Pick a mode (start menu, `?mode=`): a fresh course of it, the camera's intro, the first visit's popup once.
   * With no `seed` named, the first game of a daily kind is the day's course (its seed and its flock), where there is
   * a day; every other game is a course nobody has seen. `sheep`: a flock of that size, with a named seed.
   */
  startMode(mode: Mode, seed?: number, sheep?: number): void {
    this.dropLesson(); // a game of the player's own: no tutorials' popup over it
    this.dropHold(); // a new course is laid: a hold was the old one's
    const days = seed === undefined ? this.dailyOnce(mode) : null;
    if (days) [seed, sheep] = [days.seed, days.sheep];
    seed ??= freshSeed();
    this.startOpen = false;
    $(this.doc, 'start-menu').hidden = true;
    this.doc.body.classList.remove('start-open');
    this.sound.setHeld('menu', false);
    this.s.upright = this.upright;
    this.setEgg(null);
    this.s.setMode(mode, seed, sheep);
    this.syncMode();
    this.score.setPage(PAGE_KEY[mode]);
    this.issue('that_ll_do');
    this.game.view.rig.set(this.homeCam);
    this.game.view.update(0, 0);
    this.game.view.startIntro();
    console.info(`[scene] mode ${mode} seed ${this.s.seed}${days ? `, the day's course: ${days.sheep} sheep` : ''}`);
    // a target game says how it is played the first time it is entered, whatever else is going on; the first visit's popup waits for the next start
    if (this.gameGuideOnce(mode)) return;
    // the day's run is already played, the server says: said once, on the day's course, with what it came to (owner 2026-11-27)
    if (days && this.played) return this.tellPlayed(this.played);
    // a visitor who is not logged in is told so before the day's course begins, and offered the login (plan M14)
    if (days && this.loggedOut) return this.tellPractice(mode);
    // the day's run does not begin until the player says so (owner 2026-11-27): held from here, before its first tick
    const days1 = this.dayUp();
    if (days1) this.dayOwed = false; // it is up: asked for here
    if (days1) this.holdDay();
    if (!this.welcomed) {
      this.welcomed = true;
      return this.askTutorial(mode); // (it asks `ready?` itself where it does not offer the tutorial)
    }
    if (days1) this.ready.open(this.gate.label);
  }

  // ---- the day's run comes first (host.ts `dayFirst`; day-gate.ts) ---------------------------------------------
  private readonly dayFirst: boolean;
  private readonly startMenu: boolean;
  private readonly gate: DayGate;
  private readonly welcome: WelcomeUI;
  private readonly ready: ReadyUI;
  private readonly playedPop: PlayedUI;
  /** The day's run as the server has it, when it was already played as the page loaded: told once (`tellPlayed`). */
  private played: DayRun | null = null;
  /** The game is paused behind the `played` popup: the pause is that popup's to lift. */
  private playedHeld = false;
  /** The day's run is laid and held for the player's word (`holdDay`): the pause is this hold's to lift. */
  private dayHeld = false;
  /** The run that is the day's (the sim's `run` of it), from the frame it is first up: the day's name shows beside the clock for it alone. */
  private dayRun: unknown = null;
  private overNew!: HTMLButtonElement;
  private gateShown: GateState | null = null;

  /**
   * The trophy button's popup (board.ts): the day's board, then the all-time board of every library game the host has
   * one for (plan M21, owner 2026-11-29: the popup goes round them), each with its button: `play`, which begins that
   * board's scored run of the day, or `already played today`. A library game's `play` is off until the day's run is
   * played, and reads `practice` to a visitor who is not logged in, who has no scored run.
   */
  private openBoards(to?: string): void {
    const host = this.boardsHost;
    const day = this.daily?.day;
    if (day === undefined) return;
    const S = BOARDS_SAID;
    const pending = this.gate.pending;
    const dayPlay: BoardSlide['play'] = this.loggedOut
      ? { said: S.practice, title: S.practiceTitle, off: false, go: () => this.playDay() }
      : pending
        ? { said: S.play, title: S.playDay, off: false, go: () => this.playDay() }
        : { said: S.played, title: S.playedTitle, off: true, go: () => {} };
    // a run of the day's board is watched only once the player's own is played (plan S2): the course is everyone's
    const today: BoardSlide = { name: BOARD_SAID.head, when: this.gate.label ?? '', board: () => this.dayRunSender.sent.then(() => this.askBoard(day, BOARD_FULL)), mayWatch: !pending, first: WATCH_SAID.first, play: dayPlay, watch: (rank, name, go) => this.watchBoardRun({ day }, rank, name, `${name} on today's board`, go) };
    const rest = Promise.all([this.loadReplay(), this.askStandings(host)]).then(([replay, all]) =>
      replay && all
        ? replay.library().filter((g) => all.games[g.id]).map((g): BoardSlide => {
            const play: BoardSlide['play'] = all.loggedOut
              ? { said: S.practice, title: S.practiceTitle, off: false, go: () => replay.playOwn(g) }
              : all.games[g.id]!.today
                ? { said: S.played, title: S.playedTitle, off: true, go: () => {} }
                : { said: S.play, title: pending ? S.dayFirst : S.playGame, off: pending, go: () => replay.playOwn(g, true) };
            const go = play.go;
            // the game begun here comes back here when it is over (`boardsWhenHome`)
            play.go = () => (go(), void (this.boardOf = { run: this.s.sim.run, game: g.id }));
            return { id: g.id, name: g.title, when: S.allTime, board: () => this.libRunSender.sent.then(() => host.libraryBoard(g.id, LIBRARY_TOP)), mayWatch: true, play, watch: (rank, name, go) => this.watchBoardRun({ game: g.id }, rank, name, `${name} on ${g.title}`, go) };
          })
        : [],
    );
    if (to === undefined) return this.boardPop.open([today], rest);
    // back on a library game's board: every board is known before the popup opens, so it opens on that one
    const run = this.s.sim.run;
    void rest.then((games) => {
      if (this.s.sim.run !== run || this.boardsBusy()) return;
      this.boardPop.open([today, ...games], undefined, 1 + games.findIndex((g) => g.id === to));
    });
  }

  /** Something is up that the leader boards do not open over by themselves: a recorded game, or another popup. */
  private boardsBusy(): boolean {
    return this.s.playing || this.boardPop.isOpen || this.library.isOpen || this.tutorials.isOpen || this.playedPop.isOpen || this.practicePop.isOpen || this.ready.isOpen;
  }

  private boardsHost!: Pick<Host, 'libraryStandings' | 'libraryBoard'>;
  /** The run that has just finished, the day's or one begun from a library game's board (`game`): the leader boards are to open after it, on its board. */
  private boardsAfter: { run: unknown; game?: string } | null = null;
  /** The game begun by `play` under a library game's board, and which board: it comes back to it (owner 2026-11-30). */
  private boardOf: { run: unknown; game: string } | null = null;
  /** When they open, by the page's clock; 0 until the dog is home. */
  private boardsDue = 0;

  /**
   * After today's run (owner 2026-11-29): 1.5 s after the dog is back at heel and still, the trophy button's popup
   * opens by itself, on the day's board. And after a game begun by `play` under a library game's board (owner
   * 2026-11-30), on that game's board. Once, for that run: not when another game has begun
   * meanwhile, and it waits while another popup is up or a recorded game plays.
   */
  private boardsWhenHome(sim: { run: unknown; dog: { command: string; atHeel?: boolean; vel: { x: number; y: number } } }): void {
    if (!this.boardsAfter) return;
    if (sim.run !== this.boardsAfter.run) return void (this.boardsAfter = null);
    const d = sim.dog;
    // at heel, not only still: a dog called off while he lay down is still for a moment where he lay
    if (d.command !== 'that_ll_do' || !d.atHeel || Math.abs(d.vel.x) > 0.5 || Math.abs(d.vel.y) > 0.5) return; // still on his way back
    const now = performance.now();
    if (!this.boardsDue) this.boardsDue = now + BOARDS_AFTER_MS;
    if (now < this.boardsDue || this.boardsBusy()) return;
    const game = this.boardsAfter.game;
    this.boardsAfter = null;
    console.info(`[ui] ${game ? `the run from the board of ${game}` : "today's run"} is over and the dog is home: the leader boards open`);
    this.openBoards(game);
  }

  /** `play` under the day's board: the day's course if it is not the one up, which asks for it; its question again if it is held; nothing more if it is being played. */
  private playDay(): void {
    if (!this.dayUp() && !(this.loggedOut && this.gate.isDay({ mode: this.s.mode, seed: this.s.seed, sheep: this.s.flock }))) return this.startDay();
    if (this.dayHeld) this.ready.open(this.gate.label);
    else if (this.s.paused) this.togglePause();
  }

  /** The day's course, from wherever the page is (a tutorial, its end): the run that comes first. */
  private startDay(): void {
    this.dailyLaid.clear();
    this.demo.set(false);
    if (this.s.paused) this.togglePause();
    this.score.hide();
    this.startMode(DAILY_GAMES[0]);
  }

  /** The course that is up is the day's, and its run is still to be finished: the run that comes first. */
  private dayUp(): boolean {
    return gateState(this.gate, { mode: this.s.mode, seed: this.s.seed, sheep: this.s.flock }, this.s.playing) === 'day';
  }

  /**
   * Hold the day's run until the player says they are ready (owner 2026-11-27; ready.ts, and the first visit's
   * welcome.ts). Held by the session's pause, on a sim that has stepped nothing: no tick and no input goes into the
   * run's log while it is held, so the run replays as if it began at the press.
   */
  private holdDay(): void {
    if (this.dayHeld) return;
    if (!this.s.paused) this.togglePause();
    this.dayHeld = true;
  }

  /**
   * `watch tutorial` (owner 2026-11-29; ready.ts, the one popup before the day's run): the first tutorial is played
   * and the day's run is owed. The library and the tutorials are open from here until the page is loaded again
   * (`syncGate`). When the tutorial is over the play button pulses green and `play today's run` floats up from it
   * once (`oweDay`); it and P then lay the day's course again, which asks the question again (`startDay`).
   * Since later that day it pulses while the tutorial plays too (`oweWhileLesson`).
   */
  private dayOwed = false;
  private dayNudge = false;
  private lookRound = false;
  /** This page load is a first visit: its tutorial ends with the note that the tutorials are always there. */
  private firstVisit = false;

  private watchFirst(): void {
    if (!this.dayHeld) return;
    void this.loadReplay().then(() => {
      if (!this.dayHeld) return;
      this.lookRound = true;
      this.gateShown = null; // drawn again: the library and the tutorials come back
      if (!this.firstTutorial(this.firstVisit ? 'first' : 'again')) return this.ready.open(this.gate.label); // none to play: the question stands
      this.firstVisit = false;
      this.dayOwed = true;
      console.info("[daily] today's run: a tutorial first. The library and the tutorials are open; play asks again");
    });
  }

  /**
   * The tutorials' popup was closed with none begun (owner 2026-11-29): where the day's run is still to play and its
   * course is not the one up (a tutorial's end), the day's course is laid, which asks for it (`startDay`, ready.ts).
   * Its course up and held: the question again. Its run being played: nothing.
   */
  private tutorialsClosed(): void {
    if (!this.gate.pending || this.s.playing) return;
    if (!this.dayUp()) return this.startDay();
    if (this.dayHeld) this.ready.open(this.gate.label);
  }

  /** A recorded game is over and the day's run is owed: the play button says so. */
  private oweDay(): void {
    if (!this.dayOwed || this.dayFloated) return;
    this.dayNudge = true;
    this.dayFloated = true;
    this.nudgePlay(true);
    this.floatPlay();
  }

  /**
   * A tutorial is playing and today's run is still to play (owner 2026-11-29): the play button shows play and pulses
   * green from the tutorial's first frame, not only once it is over, and a press, or P, lays the day's course, which
   * asks for it (`startDay`). `play today's run` still floats up from it once, when the tutorial is over (`oweDay`).
   */
  private dayFloated = false;
  private oweWhileLesson(): void {
    if (this.dayNudge && this.dayHeld) {
      // the day's run is up and asked for (a press on the pulsing button took the game from a tutorial, whose end owed it again): nothing is owed
      this.dayNudge = false;
      this.dayOwed = false;
      this.nudgePlay(false);
      this.doc.getElementById('play-float')?.remove();
    }
    if (!this.lessonOn || this.dayNudge || !this.gate.pending || this.dayHeld || this.dayUp()) return; // (the day's course is up again: the tutorial is on its way out)
    this.dayOwed = true;
    this.dayNudge = true;
    this.nudgePlay(true);
  }

  /** The play button once a tutorial watched before the day's run is over: it pulses green and says what it does now, `play today's run`, and not that it pauses. */
  private pauseTitle: string | null = null;
  private nudgePlay(on: boolean): void {
    const b = $(this.doc, 'pause-btn');
    if (on === b.classList.contains('nudge')) return;
    b.classList.toggle('nudge', on);
    if (on) this.pauseTitle = b.title;
    b.title = on ? PLAY_SAID : (this.pauseTitle ?? b.title);
    b.setAttribute('aria-label', on ? PLAY_SAID : this.s.paused ? 'resume' : 'pause');
  }

  /** `play today's run`, over the play button: it floats up and is gone (game.css `play-float`). */
  private floatPlay(): void {
    const at = $(this.doc, 'pause-btn').getBoundingClientRect();
    this.doc.getElementById('play-float')?.remove();
    const say = this.doc.createElement('div');
    say.id = 'play-float';
    say.textContent = PLAY_SAID;
    say.style.left = `${at.left + at.width / 2}px`;
    say.style.top = `${at.top}px`;
    say.addEventListener('animationend', () => say.remove());
    this.doc.body.appendChild(say);
  }

  /** The pause button, the pad's and P: while the play button says `play today's run` they lay the day's course, which asks; else they pause and resume. */
  private pressPause(): void {
    if (this.dayNudge) return this.startDay();
    this.togglePause();
  }

  /**
   * The play / pause button is also the new game's (owner 2026-11-29: there is no `+` button of its own). While no
   * game is being played, the run on the field being over, it shows `+` and a press begins a new game on a new
   * course, at once: there is no game to ask about ending. Never while the day's run is still to be finished, where
   * the host has one: the button stays play and pause there, and `play today's run` when that is owed (`oweDay`).
   * P and the pad's pause are the pause's alone.
   */
  private slotNew = false;
  private static readonly NEW_SAID = 'new game: draw a new course and start again';
  private slotTitle = '';
  private syncSlot(over: boolean): void {
    const on = over && !this.gate.pending && !this.dayNudge;
    if (on === this.slotNew) return;
    this.slotNew = on;
    const b = $(this.doc, 'pause-btn');
    b.classList.toggle('new', on);
    if (on) this.slotTitle = b.title;
    b.title = on ? App.NEW_SAID : this.slotTitle || b.title;
    b.setAttribute('aria-label', on ? 'new game' : this.s.paused ? 'resume' : 'pause');
  }

  /**
   * While a game is being played (owner 2026-11-30) the trophy, library and tutorials buttons give their place to one
   * long `that'll do` (game.css `body.game-on`). Being played: a course is laid and its run is not over, and no
   * recorded game or demo handler is giving the inputs; the day's scored run, only once it has had an input of the
   * player's. Once the game is over the three buttons are there again.
   *
   * And that'll do ends a game: the player's own (this button, the shepherd pad's, the key), given in a game being
   * played, once the dog has come to rest at heel. Ended as F ends it, an input of the run, so its log replays.
   * Any other command before he is home and the game goes on. Given before any other command, he is home already
   * and the game is over at once: how to get back to the three buttons from a game not begun.
   */
  private gameOn = false;
  private recallOf: unknown = null;
  private seenRun: unknown = null;
  private seenInputs = 0;
  private syncRecall(sim: { run: unknown; dog: { command: string; atHeel?: boolean; vel: { x: number; y: number } } }, over: boolean): void {
    const s = this.s;
    if (sim.run !== this.seenRun) {
      // a new run: what it has been given so far (the recall a course starts with) is nobody's
      this.seenRun = sim.run;
      this.seenInputs = s.inputCount;
      this.recallOf = null;
    }
    // from the moment a game is laid (owner 2026-11-30: "just started a new game. that'll do button not showing"), but for the day's
    // scored run, which keeps the three buttons until its first command: its boards are to be seen before it, and a press at heel would spend it
    const on = !over && !this.startOpen && !s.playing && s.demoRun !== sim.run && (this.gateShown !== 'day' || s.inputCount > this.seenInputs);
    if (on !== this.gameOn) {
      this.gameOn = on;
      this.doc.body.classList.toggle('game-on', on);
      $(this.doc, 'recall-btn').hidden = !on;
    }
    if (this.recallOf === null) return;
    const d = sim.dog;
    if (!on || this.recallOf !== sim.run || d.command !== 'that_ll_do' || s.battle) return void (this.recallOf = null);
    if (s.paused || !d.atHeel || Math.abs(d.vel.x) > 0.5 || Math.abs(d.vel.y) > 0.5) return; // still on his way back
    this.recallOf = null;
    console.info("[ui] that'll do, and the dog is home: the game is over");
    this.calledOff = sim.run; // he was called off already, by the player: the call-off a game's end gives is not said a second time
    s.finishRun();
  }

  private pressSlot(): void {
    $(this.doc, 'pause-btn').blur();
    if (this.slotNew) return this.beginNew(null);
    this.pressPause();
  }

  /** The held run is no longer up (another course, a recorded game): the hold and the play button's pulse go with it. It is asked for again when the day's course is laid again. */
  private dropHold(): void {
    this.liftRest();
    this.dayHeld = false;
    this.dayNudge = false;
    this.dayFloated = false;
    this.nudgePlay(false);
    this.doc.getElementById('play-float')?.remove();
  }

  /** The player's word (`yes, play today's run`, or the welcome's `no, just play game`): the held run begins. */
  private releaseDay(): void {
    if (!this.dayHeld) return;
    this.dropHold();
    if (this.s.paused) this.togglePause();
    console.info("[daily] today's run begins");
  }

  /**
   * The day's game opened again after its run was played (owner 2026-11-27; played.ts): the title and the score of
   * that run, and that this is free play. Once per page load; the game is held behind it, and it stands in for the
   * first visit's question on this start.
   */
  private tellPlayed(run: DayRun): void {
    this.played = null;
    this.welcomed = true;
    if (!this.s.paused) {
      this.togglePause();
      this.playedHeld = true;
    }
    const title = run.score === undefined ? '' : rankName(this.s.sim as unknown as { p: Record<string, number>; run: { reference: number } }, run.score);
    this.playedPop.open(this.gate.label, title, run.score, this.dayBoard(Promise.resolve()), this.dayStreak(Promise.resolve()));
  }

  // ---- a visitor who is not logged in plays as practice (plan M14; host.ts `dayRun` `logged-out`, `logIn`) ----------
  private readonly logIn: Host['logIn'];
  private readonly practicePop: PracticeUI;
  /** The host's server says the visitor is not logged in: no attempt, nothing held back, the login offered. */
  private loggedOut = false;
  /** The game is paused behind the practice popup: the pause is that popup's to lift. */
  private practiceHeld = false;
  /** The game the practice popup was opened on, while a first visit's question is still to follow it. */
  private practiceThen: Mode | null = null;
  /** A practice run's result has been told in the popup on this page load: after that the end overlay says it alone. */
  private practiceTold = false;

  /** The day's course is laid for a visitor who is not logged in: held, and they are told it is practice (practice.ts). */
  private tellPractice(mode: Mode): void {
    if (!this.s.paused) {
      this.togglePause();
      this.practiceHeld = true;
    }
    this.practiceThen = this.welcomed ? null : mode;
    this.welcomed = true;
    this.practicePop.open(this.gate.label);
  }

  /** `play as practice`: the held game begins; a first visit is then asked about the tutorial, as on any host. */
  private releasePractice(): void {
    if (this.practiceHeld && this.s.paused) this.togglePause();
    this.practiceHeld = false;
    console.info('[daily] practice begins');
    const mode = this.practiceThen;
    this.practiceThen = null;
    if (mode) this.askTutorial(mode);
  }

  private readonly askBoard: Host['board'];
  private readonly askBoardRun: Host['boardRun'];

  /**
   * `watch` on a row of a board (plan S2, owner 2026-11-28): the run's log is asked of the host and played as a
   * replay, as the library's `watch` of the player's own best is (replay.ts `watchRun`). `go`: the popup's leave to
   * begin, asked once the log is here. Why it was not played, or null.
   */
  private async watchBoardRun(of: BoardOf, rank: number, name: string, title: string, go: () => boolean): Promise<string | null> {
    const log = await this.askBoardRun(of, rank, name).catch(() => null);
    const replay = log ? await this.loadReplay() : null;
    if (!log || !replay) {
      console.info(`[ui] a board's run not watched: place ${rank}: none was given`);
      return WATCH_SAID.none;
    }
    if (!go()) return null;
    const no = replay.watchRun({ log, fingerprint: '' }, title);
    console.info(`[ui] a board's run ${no ? `not watched: ${no}` : `watched: place ${rank}, ${log.ticks} ticks`}`);
    return no;
  }

  /** The day's board for the played popup (plan M6), asked once `after` settles: the run just finished is on it by then. */
  private dayBoard(after: Promise<void>): Promise<Board | null> | undefined {
    const day = this.gate.day;
    if (day === null) return undefined;
    return after.then(() => this.askBoard(day)).catch(() => null);
  }

  private readonly askStreak: Host['streak'];

  /** The player's streak for the played popup (plan M11), asked once `after` settles: the run just finished counts by then. */
  private dayStreak(after: Promise<void>): Promise<Streak | null> | undefined {
    if (this.gate.day === null) return undefined;
    return after.then(() => this.askStreak()).catch(() => null);
  }

  /** The run whose end overlay carries the day's lines (`showOverDay`); null: none does. */
  private overDayOf: unknown = null;
  /** `join the community` on the end overlay (plan M13; join.ts). */
  private joinUI: JoinUI | null = null;

  /**
   * The Reddit half of the result (plan M7; owner 2026-11-27): under the score of the day's run, on the end overlay,
   * the player's place on today's board (`today · 3 of 41`) and the streak (`streak · 3 days · best 7`). They are the
   * answers the "you have played today's run" popup was given (`dayBoard`, `dayStreak`), in its words (played.ts
   * `streakSaid`; result.ts `placeSaid`). Each line shows when its answer comes, and not at all where there is none:
   * the website, a run with no place. `run` null takes them away, as any other game does. `practice` (plan M14): the
   * run is a logged-out visitor's on the day's course, and the lines are that it is practice and the login's button.
   */
  private showOverDay(run: unknown, board?: Promise<Board | null>, streak?: Promise<Streak | null>, practice = false): void {
    this.overDayOf = run;
    const box = this.doc.getElementById('over-day');
    if (!box) return;
    const place = box.querySelector<HTMLElement>('.place')!;
    const days = box.querySelector<HTMLElement>('.streak')!;
    const said = box.querySelector<HTMLElement>('.practice')!;
    const login = box.querySelector<HTMLElement>('#over-login')!;
    box.hidden = place.hidden = days.hidden = said.hidden = login.hidden = true;
    if (!run) return;
    if (practice) {
      // a visitor who is not logged in (plan M14): that the run is practice, and the login. No place, no streak
      said.textContent = PRACTICE_SAID.over;
      login.textContent = PRACTICE_SAID.offer;
      said.hidden = login.hidden = box.hidden = false;
      console.info(`[ui] end overlay: ${PRACTICE_SAID.over}`);
      return;
    }
    const say = (el: HTMLElement, text: string): void => {
      if (this.overDayOf !== run || !text) return;
      el.textContent = text;
      el.hidden = box.hidden = false;
      console.info(`[ui] end overlay: ${text}`);
    };
    void board?.then((b) => say(place, b ? placeSaid(b) : ''), () => {});
    void streak?.then((s) => say(days, s ? streakSaid(s) : ''), () => {});
  }

  /**
   * The player's standings on the library's boards (plan M21), asked for the library's popup each time it opens and
   * kept here: they say which `play` begins a scored run. An ask with no answer leaves what was known.
   */
  private askStandings(host: Pick<Host, 'libraryStandings'>): Promise<LibraryStandings | null> {
    const fresh = !this.libAsked; // the first of a page load: no run of this page's can be under way
    this.libAsked = true;
    return host.libraryStandings(fresh).then(
      (all) => (this.libStandings = all ?? this.libStandings),
      () => this.libStandings,
    );
  }

  /**
   * A library game's scored run finished (plan M21): its place on that game's board under the score, in the day's own
   * line of the end overlay (`all time · 3 of 41`), when the server has answered. It goes as the day's lines go.
   */
  private showOverLibrary(run: unknown, placed: Promise<RunPlaced | null>, game: string | undefined, score: number): void {
    this.showOverDay(run);
    const box = this.doc.getElementById('over-day');
    const place = box?.querySelector<HTMLElement>('.place');
    void placed.then((p) => {
      const st = game === undefined ? undefined : this.libStandings?.games[game];
      if (st && p?.scored) Object.assign(st, { score: p.rank ? score : null, rank: p.rank ?? null, of: p.of ?? st.of });
      const text = libraryPlaceSaid(p);
      if (this.overDayOf !== run || !text || !box || !place) return;
      place.textContent = text;
      place.hidden = box.hidden = false;
      console.info(`[ui] end overlay: ${text}`);
    });
  }

  private releasePlayed(): void {
    if (!this.playedHeld) return;
    this.playedHeld = false;
    if (this.s.paused) this.togglePause();
    console.info('[daily] free play begins');
  }

  /** Grey what is held back until the day's run is finished, each in its place with the reason as its title (owner 2026-11-27). Once a frame; it writes only on a change. */
  private syncGate(): void {
    const state = gateState(this.gate, { mode: this.s.mode, seed: this.s.seed, sheep: this.s.flock }, this.s.playing);
    if (state === this.gateShown) return;
    const first = this.gateShown === null && !this.lookRound;
    this.gateShown = state;
    if (first && state === 'open') return; // nothing was ever held back: the page's own titles stand
    const set = (id: string, off: boolean, why: string, was: string): void => {
      const b = $(this.doc, id) as HTMLButtonElement;
      b.disabled = off;
      b.title = off ? why : was;
    };
    const early = this.lookRound; // `watch tutorial`: the library and the tutorials are open before the day's run
    set('sheep-btn', state !== 'open' && !early, GATE_WHY.library, 'library: every recorded game, its result, your best, and analysis, demo, watch and play');
    set('tutorials-btn', state !== 'open' && !early, GATE_WHY.tutorials, 'tutorials: short games that stop at each command for you to press it');
    this.overNew.textContent = state === 'open' ? 'new run' : "today's game";
    this.overNew.title = state === 'open' ? 'a brand-new random course' : GATE_WHY.today;
    console.info(`[daily] ${state === 'open' ? "today's run is finished: nothing is held back" : state === 'day' ? (early ? "today's run: new game is off until it is finished" : "today's run: new game, the library and the tutorials are off until it is finished") : "today's run is still to come"}`);
  }

  /**
   * A first visit, on every host (once per browser; owner 2026-11-27, first only where the day's run comes first, then
   * everywhere the same day): asked whether to watch a tutorial before playing (welcome.ts). Not asked when the page
   * has no tutorial to show, and the visit then stays a first one.
   */
  private askTutorial(mode: Mode): void {
    // no tutorial is offered (not a first visit, or the page has none): the day's run, if it is held, is asked for as on any other day
    const ready = (): void => {
      if (this.dayHeld && this.dayUp()) this.ready.open(this.gate.label);
    };
    // where the day's run is held there is one popup (owner 2026-11-29; ready.ts): it offers the tutorial itself, on every visit
    if (this.dayHeld && this.dayUp()) {
      this.firstVisit = this.demo.newHere();
      if (this.firstVisit) this.demo.seen();
      return ready();
    }
    if (!this.demo.newHere()) return ready();
    void this.loadReplay().then((replay) => {
      if (!replay || this.startOpen || this.s.mode !== mode || this.s.playing || !this.demo.newHere() || !replay.tutorialFor(FIRST_TUTORIAL, mode)) return ready();
      this.demo.seen();
      this.welcome.open(); // `no, just play game` is the player's word too: no second popup (`releaseDay`)
    });
  }

  /** `yes, play tutorial`, and the ready popup's `watch tutorial`: the first tutorial. It is a recorded game, so it is nobody's run and never the day's. True: it is playing. */
  private firstTutorial(lesson: 'first' | 'again' = 'first'): boolean {
    const game = this.replay?.tutorialFor(FIRST_TUTORIAL, this.s.mode);
    const no = game ? this.replay!.playTutorial(game) : 'no tutorial on this page';
    if (no) console.info(`[ui] tutorial not played: ${no}`);
    else this.lesson = lesson; // (after `playRecording`, which takes it back for any other recorded game)
    return !no;
  }

  /**
   * A tutorial is being played, the first visit's or one begun from the tutorials button's popup: when it has been
   * played to its end the tutorials are shown (`recordingOver`). Never a library game's `analysis`, which stops alike.
   */
  private lesson: 'first' | 'again' | null = null;
  /** A tutorial has been played to its end: the tutorials' popup is owed once its score has been counted up (`showResult`). */
  private lessonOver: 'first' | 'again' | null = null;
  /** The wait between the end of a tutorial's score and the tutorials' popup (`TUTORIALS_AFTER_MS`); 0 for none. */
  private lessonTimer = 0;

  /** No tutorial is being played and no popup is owed for one: another game has begun. */
  private dropLesson(): void {
    this.lesson = null;
    this.lessonOver = null;
    if (this.lessonTimer) clearTimeout(this.lessonTimer);
    this.lessonTimer = 0;
  }

  /**
   * A recorded game is over (replay.ts `over`). A tutorial, played to its end (owner 2026-11-29): once its score has
   * been counted up on the end overlay, and `TUTORIALS_AFTER_MS` more, the tutorials button's popup opens again. After the
   * first visit's (owner 2026-11-28) it opens with a note that the tutorials are always there (tutorials.ts
   * `TOUR_SAID`; until 2026-11-29 the library, its `tutorial` buttons pulsing). Not when the player took the dog
   * part-way: they are playing. Nor when another game begins meanwhile (`dropLesson`).
   */
  private recordingOver(watch: Watch, taken: boolean): void {
    const lesson = this.lesson;
    this.dropLesson();
    this.oweDay();
    if (lesson && !taken && watch === 'tutorial') this.lessonOver = lesson; // (the end overlay comes next: `showResult`)
  }

  /** A tutorial's score has been counted up on the end overlay: the tutorials' popup, `TUTORIALS_AFTER_MS` from now. */
  private lessonScored(): void {
    const lesson = this.lessonOver;
    if (!lesson || this.lessonTimer) return;
    this.lessonOver = null;
    this.lessonTimer = window.setTimeout(() => {
      this.lessonTimer = 0;
      if (!this.replay) return;
      const gated = ($(this.doc, 'tutorials-btn') as HTMLButtonElement).disabled;
      this.tutorials.open(this.replay.tutorials(), lesson === 'first' ? (gated ? 'gated' : 'open') : null);
    }, TUTORIALS_AFTER_MS);
  }

  /**
   * Play a recorded game through the picture (replay.ts, src/game/playback.ts): its game on a new sim, as `startMode`
   * begins one, but with no input of the page's own: every input is the recording's. Returns why not, if not.
   */
  /** The recorded games' popup, `play`: a game of the player's own on a recorded game's course. */
  playCourse(mode: Mode, seed: number, bench: { score: number; bust: boolean; ticks: number; game?: string; scored?: boolean }, sheep?: number): void {
    this.bench = { mode, seed, upright: this.upright, flock: sheep ?? null, ...bench };
    this.demo.set(false);
    if (this.s.paused) this.togglePause();
    this.score.hide();
    this.startMode(mode, seed, sheep);
  }

  playRecording(start: () => string | null): string | null {
    this.s.upright = this.upright;
    this.demo.set(false);
    const no = start(); // (Playback.start: refused, nothing has changed)
    if (no) return no;
    this.dropLesson();
    this.dropHold(); // the day's run is no longer up: it is asked for again when it is laid again
    this.ready.close();
    this.playedHeld = false;
    this.playedPop.close();
    this.practiceHeld = false;
    this.practiceThen = null;
    this.practicePop.close();
    this.setEgg(null);
    this.startOpen = false;
    $(this.doc, 'start-menu').hidden = true;
    this.doc.body.classList.remove('start-open');
    this.sound.setHeld('menu', false);
    if (this.s.paused) this.togglePause();
    this.syncMode();
    this.score.setPage(PAGE_KEY[this.s.mode]);
    this.score.hide();
    this.game.view.rig.set(this.homeCam);
    this.game.view.update(0, 0);
    this.game.view.startIntro();
    this.welcomed = true; // a recorded game is not the moment for the welcome
    return null;
  }

  /** Capture is allowed: the switch (on unless it was switched off), and the host's leave to see diagnostics at all. */
  private get replayOn(): boolean {
    return this.diagnostics && this.settings.prefs.allowCapture;
  }

  /** The host's answer to `mayDiagnose` (main.ts): without it the diagnostics button is hidden and replay mode is off. */
  setDiagnostics(allowed: boolean): void {
    this.diagnostics = allowed;
    if (!this.startMenu) this.pad.menuBtn.hidden = !allowed;
    this.syncReplay();
  }

  /** Replay mode was switched (or the page just loaded): show or hide what is only replay mode's (game.css `body.replay-mode`). */
  private syncReplay(): void {
    const on = this.replayOn;
    this.doc.body.classList.toggle('replay-mode', on);
  }

  /** The recorded games' code and the recordings themselves, fetched once, apart from the main script. Null: it did not load. */
  private loadReplay(): Promise<ReplayUI | null> {
    return (this.replayLoad ??= import('./replay').then(
      ({ ReplayUI }) => {
        return (this.replay = new ReplayUI(this.doc, { over: (watch, taken) => this.recordingOver(watch, taken), session: this.s, modes: this.modes, upright: () => this.upright, on: () => this.replayOn, isPaused: () => this.s.paused, togglePause: () => this.togglePause(), controls: () => this.pad.openControls(), runs: () => this.runs.list(), earned: () => this.score.earnedTitle, play: (start) => this.playRecording(start), playCourse: (mode, seed, bench, sheep) => this.playCourse(mode, seed, bench, sheep), watch: () => this.settings.prefs.watch, setWatch: (w) => this.settings.setWatch(w), hold: (on) => this.sound.setHeld('replay', on), project: (x, y) => { const st = $(this.doc, 'stage'); return this.game.view.project(x, y, st.clientWidth, st.clientHeight); } }));
      },
      (error: unknown) => {
        this.replayLoad = null;
        console.warn('[replay] replay mode did not load:', error);
        return null;
      },
    ));
  }

  /** When the face-off cards were last written (performance.now() ms), and what they said. */
  private faceOffAt = 0;
  private faceOffHtml = '';

  /**
   * A confrontation (owner 2026-11-21: the stand-off, the turn, a bellwether's hold; sim `interaction`): the sheep's card and
   * the dog's are up for as long as it lasts, the sheep's on top, on the side of the stage away from the pad. They are the
   * paused game's cards (sheep-card.ts), kept live a few times a second.
   */
  private faceOffFrame(): void {
    const el = $(this.doc, 'face-off');
    const it = this.s.sim.interaction as { i: number } | null;
    const on = !!it && !this.startOpen && !this.lessonOn; // (not in a tutorial, owner 2026-11-30: its popup is the one thing to read)
    if (el.hidden === on) el.hidden = !on;
    if (!on) { this.faceOffHtml = ''; return; }
    const t = performance.now();
    if (this.faceOffHtml && t - this.faceOffAt < 200) return;
    this.faceOffAt = t;
    const html = `<div class="fc">${sheepCardHtml(this.s.sim, it.i)}</div><div class="fc">${sheepCardHtml(this.s.sim, 'dog')}</div>`;
    if (html !== this.faceOffHtml) { this.faceOffHtml = html; el.innerHTML = html; }
  }

  /** A taken sheep has gone into the pen: her friend at the gate says her word and the shepherd answers a second later (sim `talk`). Nothing is said while the friends are shown nowhere (friends.ts): the words are only taken off the sim's list. */
  private talkFrame(): void {
    const sim = this.s.sim;
    const said = sim.talk as { who: string; says: string; reply: string }[];
    const stage = $(this.doc, 'stage');
    const over = (at: () => { x: number; y: number }, up: number) => () => {
      const p = at();
      return this.game.view.project(p.x, p.y, stage.clientWidth, stage.clientHeight, undefined, up);
    };
    while (said.length) {
      const t = said.shift()!;
      const fr = FRIENDS.find((f) => f.id === t.who);
      if (!fr || !FRIENDS_SHOWN) continue;
      this.game.view.friends.stay(fr.id, 6); // she is no longer there for a taken sheep: she stays to say it and hear the answer
      this.talk.say(fr.name, t.says, over(() => friendPos(sim), fr.height + 2));
      this.talk.say('The Shepherd', t.reply, over(() => handlerPos(sim), HANDLER_HEIGHT + 2), 1);
    }
    this.talk.frame();
  }

  /** The guide (by itself the first time a target game is entered; it was a button of the help popup too, until the recorded games' popup took that place): the cast, or in a target game (Gold Rush, The Nursery, Black Sheep Row, Skittish Flats) how that game is played. */
  openGuide(): void {
    const s = this.s;
    openSheepGuide(this.doc, {
      params: () => s.params,
      isPaused: () => s.paused,
      togglePause: () => this.togglePause(),
      game: () => {
        const kind = MODE_TARGET[s.mode];
        return kind ? { title: MODE_INFO[s.mode].title, count: (s.sim.sheep as { kind: string }[]).filter((q) => q.kind === kind).length } : undefined;
      },
    });
  }

  /** Target games whose popup has opened by itself since the page loaded (the fallback when storage is refused). */
  private readonly guided = new Set<Mode>();

  /** Open a target game's popup the first time this player enters it (kept in localStorage, one key per game). True: it opened. */
  private gameGuideOnce(mode: Mode): boolean {
    if (!MODE_TARGET[mode] || this.guided.has(mode)) return false;
    this.guided.add(mode);
    const kv = this.kv;
    const key = `odhd.gameguide.${mode}`;
    try {
      if (kv?.getItem(key)) return false;
      kv?.setItem(key, '1');
    } catch {
      /* storage refused: once per page load */
    }
    this.openGuide();
    return true;
  }

  /** Show what only some modes have (battle stations, the assault's status). */
  private syncMode(): void {
    const assault = this.s.mode === 'assault';
    this.doc.body.dataset.mode = this.s.mode;
    $(this.doc, 'battle-btn').hidden = !assault;
    $(this.doc, 'side-assault').hidden = !assault;
    document.title = `A Flock to Talk About · ${MODE_INFO[this.s.mode].title}`;
  }

  /**
   * A recorded game is playing (replay.ts: a replay, a demo or a tutorial): the press answers a stop's popup, or is not
   * the one it asked for, or comes when nothing is asked, and either way it goes no further. False: none is playing, the press is the player's.
   */
  private stopped(press: string): boolean {
    return this.replay?.press(press) ?? false;
  }

  /** Voice commands, where the host offers them (src/ui/voice.ts). */
  private readonly voice: VoiceUI | null;
  /** The command being given was said by the player: the shepherd does not say it back. */
  private byVoice = false;

  /**
   * A phrase's command was heard (docs/plan-voice.md, V2). Ignored wherever a press would be or the player is not
   * playing: the start menu, a pause, a popup, a recorded game. Then it is its pad's button (`voiceCommand`), given as
   * a press is, but for the shepherd's voice.
   */
  heard(said: string): void {
    if (this.startOpen || this.s.paused || this.pad.controlsOpen || this.boardsBusy()) return;
    const cmd = voiceCommand(said, this.pad.id, this.soOn);
    console.info(`[voice] heard ${said}${cmd === null ? ': no command here' : cmd === said ? '' : `: ${cmd}`}`);
    if (cmd === null) return;
    if (cmd === NIP) return this.heelNip();
    this.issue(cmd, undefined, 'voice');
  }

  issue(cmd: string, flavor?: 'bark' | 'lean', by: 'press' | 'voice' = 'press'): void {
    if ((this.s.sim.run as { finished?: boolean }).finished) return; // the game is over: no command, by button or key, until the next one
    if (this.soOn) return; // a ram's stand-off: nothing but the nip (owner 2026-11-28)
    if (this.stopped(cmd)) return;
    // the shepherd pad's Easy and Lie Down follow the flank he is on, and so do the arcade pad's; the arcold pad's are what they say
    // …and the arcade pad's Easy goes on to steady (format.ts arcadePress)
    // an easter egg's dog takes no notice of it (eggs.ts): the shepherd says it all the same
    if (this.corgi && eggIgnores(cmd)) {
      const said = commandLabel('', cmd);
      this.pad.flash(said);
      this.sound.command(said);
      this.updateStrip();
      return;
    }
    const press = this.pad.id === 'arcade' ? arcadePress(cmd, this.s.sim.dog) : null;
    const sent = press ? press.send : this.pad.id === 'shepherd' ? padCommand(cmd, this.s.sim.dog) : cmd;
    this.sayAs = press ? (press.say ?? null) : sent === cmd || cmd === 'walk_on' ? null : cmd === 'easy' ? 'EASY' : 'LIE DOWN';
    this.byVoice = by === 'voice';
    const ok = this.s.issue(sent, flavor, press?.pace);
    this.byVoice = false;
    this.sayAs = null;
    if (ok) this.recallOf = cmd === 'that_ll_do' && this.gameOn ? this.s.sim.run : null; // any other command: the game goes on (`syncRecall`)
    const refused = ok ? undefined : REFUSED[cmd];
    if (refused) this.pad.flash(refused);
    if (cmd === 'battle_stations' && !ok) this.game.view.assault.flashNote('battle stations — no wolves in any gun’s sights');
    this.updateStrip();
  }

  heelNip(): void {
    if (this.stopped('nip')) return;
    if (this.soIntro.on) return; // the count is still running: the bar is not live yet
    this.s.heelNip(); // only in the stand-off game, which says what the press was (standoffFrame)
  }

  /**
   * The space bar (owner 2026-11-21): the ONLY key for the special buttons up beside the pad (`specialsUp`): Turn, the
   * nip, Take This, Take These, Take Those, Get In, Leave It, Leave These. None has a letter of its own. With one up,
   * space (shift or not) presses it. With two up, space presses the right-hand one and shift-space the left-hand one,
   * whichever they are. Each button shows its key (standoffFrame).
   */
  special(shift = false): void {
    const up = this.specialsUp.filter((id) => id !== 'pause'); // the big pause button is P's, never space's
    const press: Record<SpecialId, () => void> = {
      pause: () => this.pressPause(),
      turn: () => this.turn(),
      nip: () => this.heelNip(),
      takeThis: () => this.takeThis(),
      takeThese: () => this.takeThese(0),
      takeThose: () => this.takeThese(1),
      getIn: () => this.getIn(),
      leaveIt: () => this.leaveIt(),
      leaveThese: () => this.leaveThese(),
    };
    if (up.length >= 2) {
      // two buttons: the first is nearest the pad, so it is the right-hand one unless the pad is on the left
      const padLeft = this.doc.body.classList.contains('pad-left');
      const [left, right] = padLeft ? [up[0]!, up[1]!] : [up[1]!, up[0]!];
      return press[shift ? left : right]();
    }
    const only = up[0];
    if (!only) return;
    // a Leave button that has only just come up is not pressed: the space that won her (a turn on the green) must not also let her go
    if ((only === 'leaveIt' || only === 'leaveThese') && performance.now() - this.leaveUpAt < 600) return;
    press[only]();
  }

  /** Take This: the dog goes in on the golden ewe inside his Take This ring (two thirds of his pressure radius). */
  takeThis(): void {
    if (this.stopped('takeThis')) return;
    if (this.pad.takesOne && this.s.takeThis()) this.pad.flash('TAKE THIS');
  }

  /** Turn: the press in the golden ewe's game; the sim reads the marker going round her (standoffFrame calls out what it was). */
  turn(): void {
    if (this.stopped('turn')) return;
    this.s.turn();
  }

  /** When a Leave button last came up beside the pad (ms, performance.now). */
  private leaveUpAt = 0;

  /** The special buttons up beside the pad this frame, nearest the pad first (standoffFrame). */
  private specialsUp: SpecialId[] = [];

  /** What the dog had taken last frame ('' for nothing): a change to a new take snaps the camera home. */
  private taking = '';

  /** How many taken ewes have got away this course (sim `dog.takeLost`), as of last frame. */
  private takeLost = 0;

  /** Leave it: the dog lets go of the golden ewe he took, and the commands work the whole flock again. */
  leaveIt(): void {
    if (this.stopped('leaveIt')) return;
    if (!this.s.leaveIt()) return;
    this.pad.flash('LEAVE IT');
    this.sound.command('LEAVE IT');
  }

  /** Take these (0, the nearer flocklet inside his Take This ring) or take those (1, the other one): it becomes the dog's working flock. */
  takeThese(which = 0): void {
    if (this.stopped(which === 1 ? 'takeThose' : 'takeThese')) return;
    if (!this.s.takeThese(which)) return;
    const said = which ? 'TAKE THOSE' : 'TAKE THESE';
    this.pad.flash(said);
    this.sound.command(said);
  }

  /** Get in: the dog runs across the weak spot of the flat group near him and splits it in two (then take these / take those). */
  getIn(): void {
    if (this.stopped('getIn')) return;
    if (!this.s.getIn()) return;
    this.pad.flash('GET IN');
    this.sound.command('GET IN');
  }

  /**
   * The line from a special button to what it means: the middle of its flocklet (`to`: sheep indices) or a point of the
   * field (get in: the weak spot). None: no line. It moves with both.
   */
  private takeLine(id: string, btn: HTMLElement, to: number[] | { x: number; y: number } | null | undefined): void {
    const line = $(this.doc, id) as unknown as SVGLineElement;
    const stage = $(this.doc, 'stage');
    let at: { x: number; y: number } | null = null;
    if (to && !btn.hidden && (!Array.isArray(to) || to.length)) {
      let x = 0, y = 0;
      if (Array.isArray(to)) {
        for (const i of to) { const q = (this.s.sim.sheep[i] as { pos: { x: number; y: number } }).pos; x += q.x / to.length; y += q.y / to.length; }
      } else ({ x, y } = to);
      at = this.game.view.project(x, y, stage.clientWidth, stage.clientHeight);
    }
    if (!at) { line.style.display = 'none'; return; }
    const sr = stage.getBoundingClientRect(), br = btn.getBoundingClientRect();
    const tx = sr.left + at.x, ty = sr.top + at.y;
    // from the point of the button's edge nearest the flocklet
    const bx = Math.max(br.left, Math.min(br.right, tx)), by = Math.max(br.top, Math.min(br.bottom, ty));
    line.style.display = '';
    line.setAttribute('x1', bx.toFixed(1)); line.setAttribute('y1', by.toFixed(1));
    line.setAttribute('x2', tx.toFixed(1)); line.setAttribute('y2', ty.toFixed(1));
  }

  /** Leave these: the commands work the whole flock again. */
  leaveThese(): void {
    if (this.stopped('leaveThese')) return;
    if (!this.s.leaveThese()) return;
    this.pad.flash('LEAVE THESE');
    this.sound.command('LEAVE THESE');
  }

  /** The stand-off game's bar: shown while a ram stands the dog off, the marker where the sim's bar is; each result is called out, a nip that lands squeals. */
  private standoffFrame(): void {
    const sim = this.s.sim;
    const so = sim.standoff as { i: number; phase: 'close' | 'bar' | 'nip' | 'stomp' | 'walk' | 'bolt' | 'feint'; stomps: number; at: number; stompAt: number } | null;
    const el = $(this.doc, 'standoff');
    const on = !!so && !this.startOpen;
    if (el.hidden === on) el.hidden = !on;
    // the player's own stand-off (owner 2026-11-28): every button but the nip is off for as long as it lasts, and its
    // first bar is held for a 3-2-1 count (the first one ever, behind a card that says what is coming). Not while a
    // recorded game or the demo handler plays: nobody is to press anything there.
    const mine = on && !this.s.playing && !this.s.demo && !this.over;
    if (mine !== this.soOn) {
      this.soOn = mine;
      this.doc.body.classList.toggle('so-on', mine);
    }
    if (!so) {
      this.soMet = false;
      this.soIntro.end(); // the game behind a count was replaced
    } else if (so.phase === 'bar' && !this.soMet) {
      this.soMet = true;
      // a tutorial's stand-off has the 3-2-1 count too (owner 2026-11-30), and no card: its heel nip's popup says what one is
      if (mine) this.soIntro.begin(performance.now());
      else if (on && this.lessonOn) this.soIntro.begin(performance.now(), false);
    }
    this.soIntro.frame(performance.now());
    const gt = sim.goldTurn as { i: number; phase: 'ring' | 'turn' | 'bolt'; cycle: number; cycles: number } | null;
    const dog = sim.dog as { take: number; these: boolean; takeLost?: number };
    const lost = dog.takeLost ?? 0;
    if (lost > this.takeLost) this.pad.flash('SHE\'S AWAY'); // out of his pressure radius: the take is off
    this.takeLost = lost;
    // take these, take those and get in are the shepherd pad's, and only while its shedding toggle is on (owner 2026-11-21): otherwise none of them appears, nor their outlines.
    // take this is the shepherd pad's too, and the arcold pad's only in a game of one special kind (owner 2026-11-23)
    const groups = this.pad.shedding && !this.startOpen && !so && !gt;
    this.game.view.overlays.takes = groups;
    // the special buttons, nearest the pad first (controls.ts specialsOffered: the popup's animations show the same ones)
    const offer = specialsOffered(sim, groups, this.pad.takesOne);
    const flk = offer.flk, cut = offer.cut;
    // while a recorded game plays (demo, tutorial, replay) Take This is not offered and its ring is not drawn (owner 2026-11-26); it is back when the player takes the dog
    const watched = this.s.playing;
    this.game.view.overlays.takeOne = !watched;
    const up: SpecialId[] = this.startOpen ? [] : watched ? offer.up.filter((id) => id !== 'takeThis') : offer.up;
    if (up.includes('takeThis')) { // a golden ewe, lamb, black sheep or yearling inside his Take This ring (two thirds of his pressure radius)
      // the button is the colour of its sheep (owner 2026-11-21), with lettering that reads on it
      const kind = (sim.sheep[sim.takeThisTarget()] as { kind: string }).kind, btn = this.pad.takeThisBtn;
      if (btn.dataset.kind !== kind) {
        btn.dataset.kind = kind;
        const hex = KIND_HEX[kind] ?? WOOL_HEX, r = hex >> 16, g = (hex >> 8) & 255, b = hex & 255;
        btn.style.setProperty('--kind', `#${hex.toString(16).padStart(6, '0')}`);
        btn.style.setProperty('--kind-ink', 0.299 * r + 0.587 * g + 0.114 * b > 140 ? '#2a1c00' : '#fff');
      }
    }
    // a confrontation's game (the turn, the stand-off bar): a big pause button on the far side of its button from the pad
    // (not beside the nip of the player's own stand-off: nothing but the nip is up there, owner 2026-11-28)
    // (nor in a tutorial, owner 2026-11-30: the game stops by itself there, and the lit button is the one to press)
    if ((gt || so) && !mine && !this.lessonOn && (up[0] === 'turn' || up[0] === 'nip')) up.push('pause');
    const pb = this.pad.bigPauseBtn;
    const label = this.s.paused ? 'resume' : 'pause';
    if (pb.dataset.label !== label) { pb.dataset.label = label; pb.textContent = label; pb.classList.toggle('paused', this.s.paused); }
    this.pad.showSpecials(up);
    const leave = (ids: SpecialId[]) => ids.includes('leaveIt') || ids.includes('leaveThese');
    if (leave(up) && !leave(this.specialsUp)) this.leaveUpAt = performance.now();
    this.specialsUp = up;
    // each button says its key (keyboards only: the stylesheet hides it on touch): space, and with two up shift-space for the left-hand one
    const keyed = up.filter((id) => id !== 'pause');
    const padLeft = this.doc.body.classList.contains('pad-left');
    keyed.forEach((id, slot) => {
      const kbd = this.pad.special(id).querySelector('kbd');
      const left = keyed.length >= 2 && slot === (padLeft ? 0 : 1); // slot 0 is nearest the pad
      const text = left ? '⇧ space' : 'space';
      if (kbd && kbd.textContent !== text) kbd.textContent = text;
    });
    this.faceOffFrame();
    this.takeLine('take-line-these', this.pad.takeTheseBtn, flk[0]);
    this.takeLine('take-line-those', this.pad.takeThoseBtn, flk[1]);
    this.takeLine('take-line-getin', this.pad.getInBtn, cut?.cut);
    // entering a take (take this: a turn on the green; take these / those): the camera goes straight to the default orbit or top view
    const taking = dog.take >= 0 ? `this:${dog.take}` : dog.these ? 'these' : '';
    if (taking && taking !== this.taking) {
      this.game.view.rig.snapHome();
      if (dog.take >= 0) { // turned: the shepherd gives her to the dog
        this.pad.flash('TAKE THIS');
        this.sound.command('TAKE THIS');
        this.settings.buzz(60);
      }
    }
    this.taking = taking;
    if (gt) {
      // the turn (the golden ewe's, and the lamb's, black sheep's and yearling's with more rings): the ring is in the scene (view/turn-ring.ts); a bolt is called out (a green press ends the game on the spot: above)
      const phase = `turn:${gt.phase}:${gt.cycle}`;
      if (phase !== this.soPhase) {
        const kind = (sim.sheep[gt.i] as { kind: string } | undefined)?.kind ?? 'golden';
        const who = ((SPECIAL_KINDS as { id: string; label: string }[]).find((k) => k.id === kind)?.label ?? kind).toUpperCase();
        // a game of several rings (lamb, black sheep, yearling) says which one is live
        this.pad.flash(gt.phase !== 'ring' ? 'SHE BOLTS' : gt.cycles > 1 ? `${gt.cycle ? 'AGAIN' : who} · ${gt.cycle + 1} OF ${gt.cycles}` : who);
        if (gt.phase === 'ring' && gt.cycle) this.settings.buzz(30);
        if (gt.phase !== 'ring') this.settings.buzz([40, 40, 40]);
      }
      this.soPhase = phase;
      return;
    }
    if (!so) {
      // a special sheep with no game of its own yet, inside the dog's interaction radius: the close-up says who she is
      const it = sim.interaction as { kind: string } | null;
      const phase = it ? `meet:${it.kind}` : '';
      // (a recorded game names only the ram and the bellwether, at their confrontations: owner 2026-11-26)
      if (it && phase !== this.soPhase && (!this.s.playing || it.kind === 'ram' || it.kind === 'bell')) this.pad.flash(((SPECIAL_KINDS as { id: string; label: string }[]).find((k) => k.id === it.kind)?.label ?? it.kind).toUpperCase());
      this.soPhase = phase;
      return;
    }
    const value = so.phase === 'bar' ? (sim.standoffValue() as number) : so.at;
    el.querySelector<HTMLElement>('.so-mark')!.style.left = `${value.toFixed(1)}%`;
    // the bands: the stomp band grows as the dog creeps in, the nip band stays put
    const nipAt = (this.s.params as { standoffNipAt: number }).standoffNipAt;
    const stompAt = Math.round(so.stompAt * 2) / 2;
    if (stompAt !== this.soStompAt || so.phase !== this.soPhase) {
      this.soStompAt = stompAt;
      el.querySelector<HTMLElement>('.feint')!.style.width = `${stompAt}%`;
      el.querySelector<HTMLElement>('.stomp')!.style.width = `${nipAt - stompAt}%`;
      el.querySelector<HTMLElement>('.nip')!.style.width = `${100 - nipAt}%`;
    }
    if (so.phase !== this.soPhase) {
      el.dataset.phase = so.phase;
      const said = { close: 'stand-off', bar: so.stomps ? 'again' : 'stand-off', nip: 'nip!', stomp: 'stomp: near miss', walk: 'walk on', bolt: 'he bolts', feint: 'feint' }[so.phase];
      el.querySelector('.so-title')!.textContent = said;
      if (so.phase !== 'close' && so.phase !== 'bar' && so.phase !== 'walk') {
        this.pad.flash({ nip: 'NIP!', stomp: 'STOMP', bolt: 'HE BOLTS', feint: 'FEINT' }[so.phase]);
        if (so.phase === 'stomp') this.settings.buzz([40, 40, 40]);
      }
      this.soPhase = so.phase;
      this.soSquealed = false;
    }
    const ram = sim.sheep[so.i] as (AudioSim['sheep'][number] & { offV: number }) | undefined;
    if (so.phase === 'nip' && !this.soSquealed && ram && ram.offV > 0) {
      this.soSquealed = true;
      this.sound.squeal(ram); // bitten: he squeals and runs
      this.settings.buzz(60);
    }
  }

  /**
   * A game ended, or a new one began (owner 2026-11-25). Ended: the dog is called off, every command button is off
   * (game.css `body.run-over`; `issue` refuses keys too) and the pad lies under `new run`, `repeat last run` and `watch last run`
   * stacked on the left, with the earned title, the score counting up and `scoring detail` beside them (`showResult`).
   */
  private setOver(over: boolean): void {
    this.over = over;
    this.doc.body.classList.toggle('run-over', over);
    if (!over) return;
    this.s.callOff();
    this.joinUI?.result();
    console.info('[ui] game over: pad off');
  }

  /** The overlay's title and score (score.ts `ScoreHost.result`): the score counts up, and is marked once it has stopped; `scoring detail` cannot be pressed until then (owner 2026-11-25). */
  /** The recorded game whose course is being played (`playCourse`): its score is the benchmark on the end overlay. */
  /** `game`: the recorded game's id, where it is one of the library's: its board is what a scored run there is for (plan M21). */
  private bench: { mode: Mode; seed: number; upright: boolean; flock: number | null; score: number; bust: boolean; ticks: number; game?: string; scored?: boolean } | null = null;

  private showResult(title: string, total: string, done: boolean): void {
    if (!this.overTitle) return; // a run can end before the overlay is built
    this.overTitle.textContent = title;
    this.overTotal!.textContent = total;
    // a bust's cause in one line under BUST, in every game on every host (plan M7; owner 2026-11-27)
    const cause = this.doc.getElementById('over-cause');
    if (cause) {
      const why = this.score.bustCause(this.s.sim);
      if (cause.textContent !== why) cause.textContent = why;
      cause.hidden = !why;
    }
    this.overTotal!.classList.toggle('done', done);
    if (done) this.lessonScored();
    this.overScore!.disabled = !done;
    this.overScore!.title = done ? 'show the scoring for the run you just finished' : 'scoring detail: once the score has been counted up';
    // a game played on a recorded game's course (the recorded games' popup, `play`): that game's title and score under the
    // player's own, smaller, as the benchmark (owner 2026-11-25). It stays for a repeat of the course, and goes with the course.
    const b = this.bench;
    const el = this.doc.getElementById('over-bench');
    if (!el) return;
    const on = !!b && b.mode === this.s.mode && b.seed === this.s.seed && b.upright === this.s.upright && b.flock === this.s.flock;
    el.hidden = !on;
    el.parentElement?.classList.toggle('bench', on);
    if (!on || !b) return;
    el.querySelector('b')!.textContent = b.bust ? 'BUST' : rankName(this.s.sim as unknown as { p: Record<string, number>; run: { reference: number } }, b.score);
    el.querySelector('i')!.textContent = fmt(b.score);
  }

  /** The sim's reference and params of each course the library has asked about (`rankOn`). */
  private readonly courses = new Map<string, { p: Record<string, number>; run: { reference: number } }>();

  /** The title a score earns on a run log's course: the course is laid once, on a session of its own, to read its reference. */
  private rankOn(log: RunLog, score: number): string {
    const key = courseKey(log);
    let sim = this.courses.get(key);
    if (!sim) this.courses.set(key, (sim = new Session(log.mode, log.seed, log.upright, log.sheep).sim as unknown as { p: Record<string, number>; run: { reference: number } }));
    return rankName(sim, score);
  }

  /** The easter egg being played, or none: the dog's breed in the picture, and a corgi's draws, which begin again with the course. */
  private setEgg(egg: Egg | null): void {
    this.egg = egg;
    this.corgi = egg ? new Rng(this.s.seed) : null;
    this.game.view.dog.setBreed(egg ?? 'collie');
  }

  /** A new course of the game being played: plain (the `+` popup's answer) or as an easter egg (the library popup's). */
  private beginNew(egg: Egg | null): void {
    this.dropHold(); // a new course: a hold was the old one's
    const seed = freshSeed();
    if (!egg) return this.setSeed(seed);
    this.s.upright = this.upright;
    this.s.setMode(this.ownMode, seed); // the mode's own params…
    Object.assign(this.s.params, EGG_PARAMS[egg]); // …but for the egg's, on a new sim
    this.s.respawn();
    this.setEgg(egg);
    this.s.issue('that_ll_do');
    this.syncMode();
    this.score.setPage(PAGE_KEY[this.s.mode]);
    this.score.hide();
    this.game.view.startIntro();
    this.pad.flash(EGG_NAME[egg]);
    console.info(`[scene] ${egg} mode: ${this.s.mode} seed ${this.s.seed}`);
  }

  restartRun(): void {
    this.liftRest();
    this.s.restart();
    if (this.egg) this.setEgg(this.egg); // the same egg again
    this.score.hide();
    this.game.view.startIntro();
  }

  /**
   * The game a new course is laid for: the one being played, unless that is none of the host's (the Training Paddock,
   * which a tutorial left up: tutorials.ts), and then the host's own first game, as the page opened on (host.ts `hostMode`).
   */
  private get ownMode(): Mode {
    return this.modes.includes(this.s.mode) ? this.s.mode : this.modes.includes('pasture') ? 'pasture' : this.modes[0]!;
  }

  setSeed(seed: number): void {
    this.liftRest();
    if (this.ownMode !== this.s.mode) return this.startMode(this.ownMode, seed); // after a tutorial on a board that is no game of this host's
    const egg = this.egg;
    if (egg) this.setEgg(null);
    const days = this.s.flock !== null;
    if (egg || days || this.s.upright !== this.upright) {
      // the page was turned since this course was laid: the new one gets the field of the layout it is now in
      // (and a game after an easter egg gets the mode's own params back, and one after the day's course the game's own flock)
      this.s.upright = this.upright;
      this.s.setMode(this.s.mode, seed);
      if (egg || days) this.s.issue('that_ll_do');
    } else this.s.setSeed(seed);
    this.score.hide();
    this.game.view.startIntro();
  }

  togglePause(): void {
    if (this.soIntro.on) return; // the count before a stand-off holds the game, and that hold is its own to lift (in the stand-off itself P and the pause buttons are off: `soOn`)
    this.flipPause();
  }

  /**
   * The field is empty and the dog is back at heel (owner 2026-11-29): the game pauses, in every game on every host,
   * once a run, so the play button shows play and the player's own resume stands. `rested`: the pause is this rule's,
   * and the next game to begin lifts it (`liftRest`).
   */
  private rested = false;
  /** One of the tutorials is playing (replay.ts `inLesson`), as of the last frame. */
  private lessonOn = false;
  private restedRun: unknown = null;

  private restWhenDone(sim: { run: unknown; dog: { command: string; atHeel?: boolean; vel: { x: number; y: number } }; sheep: { through?: boolean; lost?: boolean }[] }): void {
    if (this.s.paused || this.startOpen || sim.run === this.restedRun) return;
    const d = sim.dog;
    // at heel, not only still (owner 2026-12-04): a game that ended while he lay down paused there, the call-off never seen
    if (d.command !== 'that_ll_do' || !d.atHeel || Math.abs(d.vel.x) > 0.5 || Math.abs(d.vel.y) > 0.5) return; // still on his way back
    if (!sim.sheep.length || sim.sheep.some((sh) => !sh.through && !sh.lost)) return; // one is still out there (a downed sheep too)
    this.restedRun = sim.run;
    this.flipPause();
    this.rested = true;
    console.info("[ui] the field is empty and the dog is at heel: paused");
  }

  /** A game begins: a pause the empty field made (`restWhenDone`) is lifted. */
  private liftRest(): void {
    if (this.rested && this.s.paused) this.flipPause();
    this.rested = false;
  }

  private flipPause(): void {
    this.rested = false; // (any other flip: the pause is no longer the rest's to lift)
    this.s.paused = !this.s.paused;
    const b = $(this.doc, 'pause-btn');
    if (!this.slotNew) b.setAttribute('aria-label', this.s.paused ? 'resume' : 'pause');
    b.classList.toggle('active', this.s.paused);
    this.sound.setHeld('pause', this.s.paused); // pause holds every sound too
    if (!this.s.paused) this.sheepCard.close();
    this.syncHint();
  }

  /** The line under the stage: the camera's hint, or while paused what a click does. */
  private syncHint(): void {
    $(this.doc, 'cam-hint').textContent = this.s.paused ? 'paused · click a sheep or the dog to see its attributes' : CAM_HINTS[this.game.view.rig.mode];
  }

  toggleDrawer(): void {
    if (!this.doc.body.classList.contains('dev-mode')) return; // the drawer is dev-only (?dev-mode=1)
    const closed = this.doc.body.classList.toggle('drawer-closed');
    const b = $(this.doc, 'drawer-btn');
    b.textContent = closed ? 'settings' : 'close';
    b.blur();
  }

  toggleOverlays(): void {
    const o = this.game.view.overlays;
    o.on = !o.on;
    $(this.doc, 'overlay-btn').classList.toggle('active', o.on);
  }

  /** Capture (owner 2026-11-18): a JSON snapshot of the game state to the clipboard + console. */
  capture(): unknown {
    const cam = this.game.view.camera;
    const rig = this.game.view.rig;
    const r1 = (v: number) => Math.round(v * 10) / 10;
    const out = {
      camera: { mode: rig.mode, pos: cam.position.toArray().map(r1), target: rig.controls.target.toArray().map(r1), dist: r1(cam.position.distanceTo(rig.controls.target)), aspect: Math.round(cam.aspect * 1000) / 1000, fov: cam.fov },
      ...this.s.sim.captureState(),
    };
    const text = JSON.stringify(out);
    console.log(`[sheep] state capture:\n${text}`);
    void navigator.clipboard?.writeText(text).catch(() => {});
    const btn = $(this.doc, 'capture-btn');
    btn.textContent = 'copied ✓';
    setTimeout(() => (btn.textContent = 'capture'), 900);
    return out;
  }

  private updateStrip(): void {
    const lit = litFor(this.pad.id, this.s.sim.dog, this.s.battle);
    for (const b of this.pad.buttons) b.classList.toggle('active', lit.includes(b.dataset.cmd!));
    this.pad.setPressure(pressureOf(this.s.sim.dog, this.s.battle));
    this.pad.setEasyFace(this.s.battle ? 0 : arcadeLevel(this.s.sim.dog));
  }

  private onKeyCapture(ev: KeyboardEvent): void {
    if (this.startOpen || this.pad.controlsOpen || (ev.target as HTMLElement)?.closest?.('input, textarea')) return;
    if (this.demo.key(ev)) ev.preventDefault();
  }

  private onKey(ev: KeyboardEvent): void {
    if (ev.defaultPrevented || this.startOpen || this.pad.controlsOpen) return;
    const t = ev.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    const k = ev.key.toLowerCase();
    const rig = this.game.view.rig;
    if (k === 'escape' && this.sheepCard.isOpen) return this.sheepCard.close();
    if (k === ' ') {
      ev.preventDefault(); // never the page's scroll
      if (!ev.repeat) this.special(ev.shiftKey); // a held key is one press; with two buttons up, shift is the left-hand one
      return;
    }
    if (this.soOn) return; // a ram's stand-off: space is the nip's, and no other key does anything (owner 2026-11-28)
    // battle stations: ⌘⇧B (Ctrl⇧B off the Mac); a browser may keep that chord, so plain B works too
    if (this.s.mode === 'assault' && k === 'b' && !ev.altKey && (ev.metaKey || ev.ctrlKey ? ev.shiftKey : true)) {
      ev.preventDefault();
      this.issue('battle_stations');
      return;
    }
    if (!ev.metaKey && !ev.ctrlKey) {
      const act: Record<string, () => void> = {
        f: () => this.s.finishRun(),
        r: () => void (this.gateShown === 'day' || this.restartRun()), // not the day's run: it is played once (the server's rule is M5's)
        d: () => this.toggleDrawer(),
        p: () => this.pressPause(),
        m: () => this.settings.toggleMute(),
        // the special buttons have no letter of their own (owner 2026-11-21): space, and shift-space for the left-hand one of two (special())
        // bark and shove (owner 2026-11-19) are game inventions, not shepherd's commands: no button and no key since 2026-11-20
        // the traditional verbs of the shepherd pad; the keys work on either pad. J K L are one row
        // (owner 2026-11-20): get out, get back, look back. Stand is ⇧↓ and steady ⇧↑ off an easy (hotkey, keyCommand).
        j: () => this.issue('get_out'),
        k: () => this.issue('get_back'),
        l: () => this.issue('look_back'),
        y: () => this.issue('steady'), // the key steady had before ⇧↑; kept
        o: () => this.toggleOverlays(),
        c: () => rig.next(), // every view in turn: the handler and dog views are back on the button and the keys (owner 2026-11-27)
      };
      const fn = act[k];
      if (fn) return fn();
      if (k >= '1' && k <= '4' && !ev.altKey) return rig.set(CAMS[+k - 1]!);
    }
    const hk = hotkey(ev.key, ev.shiftKey, ev.altKey);
    if (hk) {
      ev.preventDefault();
      // (the arcade pad's ⇧↑ is its Easy button, which goes on to steady by itself)
      this.issue(this.pad.id === 'arcade' ? hk[0] : keyCommand(hk[0], this.s.sim.dog, this.s.battle), hk[1]);
    }
  }

  /** The camera a game opens in and goes back to: orbit, or on the upright page the top view, where the whole pasture is easiest to see. */
  private get homeCam(): CamMode {
    return this.upright ? 'top' : 'orbit';
  }

  /**
   * The upright page (game.css `html.upright`, owner 2026-11-23): the pasture on top, the command pad under it, and
   * at the foot, outside the pasture, one row of icon buttons: the camera button (each press the next view), pause, the
   * other icon buttons, and `new` as an icon. A host may hold the page upright always (Reddit does); a phone is while
   * it is held upright, and goes back to the landscape page when it is turned (src/ui/host.ts).
   */
  private watchLayout(always: boolean): void {
    const doc = this.doc;
    const rig = this.game.view.rig;
    const cam = $(doc, 'cam-toggle');
    cam.addEventListener('click', () => {
      rig.next(); // orbit, top, handler, dog (owner 2026-11-27)
      cam.blur();
    });
    const show = (mode: CamMode) => (cam.dataset.mode = mode);
    show(rig.mode);
    rig.onChange(show);
    const bar = doc.createElement('div');
    bar.id = 'foot-bar';
    $(doc, 'app').append(bar);
    // the landscape page's top view stacks the buttons down the left edge (game.css): the camera keeps the field clear of them
    const topColumn = () => {
      const stage = $(doc, 'stage');
      const on = !this.upright && rig.mode === 'top' && !doc.body.classList.contains('pad-left');
      rig.topLeft = on ? Math.max(0, Math.round($(doc, 'cam-bar').getBoundingClientRect().right - stage.getBoundingClientRect().left)) : 0;
    };
    rig.onChange(() => requestAnimationFrame(topColumn));
    new ResizeObserver(topColumn).observe($(doc, 'stage'));
    new MutationObserver(topColumn).observe(doc.body, { attributes: true, attributeFilter: ['class'] }); // the pad changing sides
    const mq = matchMedia(UPRIGHT_QUERY);
    const sync = () => this.setUpright(always || mq.matches, bar);
    mq.addEventListener('change', sync);
    this.upright = !this.upright; // so the first sync lays the page out
    sync();
  }

  /**
   * Lay the page out upright or not. The button rows move into the foot bar and back (the rest is CSS), and the
   * camera goes to that layout's own view. The field does not change under a run: the next new course gets the
   * layout's field (`setSeed`, `startMode`).
   */
  private setUpright(on: boolean, bar: HTMLElement): void {
    if (on === this.upright) return;
    this.upright = on;
    const doc = this.doc;
    doc.documentElement.classList.toggle('upright', on);
    const rows = $(doc, 'center-stack');
    if (on) bar.append(rows);
    else $(doc, 'stage').insertBefore(rows, $(doc, 'stress'));
    this.replay?.place(on);
    this.game.view.rig.set(this.homeCam);
    this.score.fit();
  }

  /** Full screen is forced on touch devices (unless the settings turn it off): browsers only grant it from a gesture, so every tap made while windowed asks again. */
  private fullscreenOnTouch(): void {
    const el = this.doc.documentElement;
    if (!matchMedia('(pointer: coarse)').matches || !el.requestFullscreen) return;
    const goFull = (ev: Event) => {
      // not from the install or diagnostics buttons and dialogs: asking for full screen uses up the tap the install prompt needs
      // … nor from the settings, where the switch that turns this off is
      if (!this.settings.prefs.fullscreen || this.doc.fullscreenElement || (ev.target as Element | null)?.closest?.('#install-btn, #install-pop, #diag-btn, #diag-pop, #settings-btn, #settings-pop, #replay-bar, #replay-pop, #replay-choose, #replay-coach')) return;
      // no orientation lock: held upright the phone gets the upright page (owner 2026-11-23)
      el.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
    };
    this.doc.addEventListener('touchend', goFull, { passive: true });
    this.doc.addEventListener('click', goFull);
  }

  /** Once per rendered frame: pad highlight, nip button, HUD, stress bar, score, demo line. */
  frame(delta: number): void {
    this.dayRunSender.frame(); // before the day's gate below is told the run finished
    this.libRunSender.frame();
    const s = this.s;
    const sim = s.sim;
    if (s.lastRun !== this.runKept) {
      this.runKept = s.lastRun; // a game of the player's just finished: into the queue of the last ten
      if (s.lastRun) {
        const days = this.gate.pending && this.gate.isDay(s.lastRun.log); // the day's run: the list of last games names it by its day
        this.runs.add(s.lastRun, Date.now(), days ? this.gate.day : null);
        if (this.bests.add(s.lastRun)) console.info('[ui] best time on this course');
        if (days) {
          this.gate.finish(); // the day's run is done: the page is as it always was
          this.played = null;
          const board = this.dayBoard(this.dayRunSender.sent);
          const streak = this.dayStreak(this.dayRunSender.sent);
          // no popup at the finish (owner 2026-11-29; until then the "you have played today's run" popup, at once): the end overlay says what it
          // came to (plan M7), and the leader boards open 1.5 s after the dog is home (`boardsWhenHome`)
          this.showOverDay(sim.run, board, streak);
          this.boardsAfter = { run: sim.run };
          this.boardsDue = 0;
        } else if (this.loggedOut && this.gate.isDay(s.lastRun.log)) {
          // a visitor who is not logged in finished a run on the day's course (plan M14): practice, said with the login.
          // The popup once per page load, with the day's best runs; the end overlay's line every time
          const score = s.lastRun.log.claimed.score;
          if (!this.practiceTold) {
            this.practiceTold = true;
            this.playedPop.openPractice(this.gate.label, rankName(sim as unknown as { p: Record<string, number>; run: { reference: number } }, score), score, this.dayBoard(Promise.resolve()), this.score.bustCause(sim) || undefined);
          }
          this.showOverDay(sim.run, undefined, undefined, true);
        } else if (this.libRun === sim.run) {
          this.showOverLibrary(sim.run, this.libRunSender.placed, this.bench?.game, s.lastRun.log.claimed.score);
        }
        const from = this.boardOf;
        this.boardOf = null;
        if (from && from.run === sim.run) {
          // begun from a library game's board: back to that board once the dog is home
          this.boardsAfter = { run: sim.run, game: from.game };
          this.boardsDue = 0;
        }
      }
    }
    if (this.overDayOf && sim.run !== this.overDayOf) this.showOverDay(null); // another game: the day's lines go with the day's run
    this.syncGate();
    // the day's name beside the clock, for the day's run alone: while it is played and on its result, not for a tutorial or a game after it (owner 2026-11-27)
    if (this.gateShown === 'day') this.dayRun = sim.run;
    this.score.dayLabel = this.dayRun === sim.run ? this.gate.label : null;
    const over = !!(sim.run as { finished?: boolean }).finished;
    if (over !== this.over) this.setOver(over);
    this.syncSlot(over);
    this.syncRecall(sim as unknown as Parameters<App['syncRecall']>[0], over);
    // the easter eggs: the dog is never still, and it is never the player's doing. One run ends, he draws the next (eggs.ts)
    if (this.corgi && !over && !s.paused && !s.playing && !(sim.dog as { runOff?: unknown }).runOff) {
      const on = (sim.sheep as { pos: { x: number; y: number }; down?: boolean; through?: boolean; lost?: boolean }[]).filter((a) => !a.down && !a.through && !a.lost).map((a) => a.pos);
      const run = eggRuns(this.corgi, (sim.dog as { pos: { x: number; y: number } }).pos, on);
      s.runOff(run.angle, run.turn, run.time);
    }
    if (over) {
      const why = this.replay ? this.replay.lastWhy() : 'not loaded yet';
      if (this.overWatch.disabled !== !!why) this.overWatch.disabled = !!why;
      const title = why ?? 'watch the game you just played again, as it went';
      if (this.overWatch.title !== title) this.overWatch.title = title;
    }
    const doc = this.doc;
    this.fpsAcc += delta;
    this.fpsFrames++;
    if (this.fpsAcc >= 0.25) {
      this.fps = this.fpsFrames / this.fpsAcc;
      this.fpsAcc = 0;
      this.fpsFrames = 0;
    }
    this.updateStrip();
    this.standoffFrame();
    const d = sim.dog;
    const p = s.params;
    const sheep = sim.sheep as { trot: boolean; stress: number }[];
    const sc = sim.score();
    if (sc.penned > this.pennedSeen && !this.startOpen) this.settings.buzz(25);
    this.pennedSeen = sc.penned;
    const hud =
      `fps ${this.fps.toFixed(0)}  cmd ${s.battle ? 'battle_stations' : d.command}${d.flankEasy ? '·easy' : ''}${d.lieSide ? (d.lieSide < 0 ? '·left' : '·right') : ''}${d.impulse ? ' ⚡' + d.impulse.name : ''}\n` +
      `intensity ${d.intensity.toFixed(2)}${d.impulseFactor > 1 ? ' ×' + d.impulseFactor.toFixed(2) : ''}  crush ${sim.crush.toFixed(1)}/${(p.crushThreshold as number).toFixed(1)}\n` +
      `trot ${sheep.reduce((n, q) => n + (q.trot ? 1 : 0), 0)}  injuries ${sim.injuries}  out ${sc.penned}/${sheep.length}\n` +
      this.score.hud(sim);
    const hudEl = $(doc, 'hud');
    if (hudEl.textContent !== hud) hudEl.textContent = hud;
    const seedInput = $<HTMLInputElement>(doc, 'seed-input');
    if (doc.activeElement !== seedInput && seedInput.value !== String(s.seed)) seedInput.value = String(s.seed);
    const herd = $<HTMLInputElement>(doc, 'herd-size');
    if (doc.activeElement !== herd && herd.value !== String(p.sheepCount)) {
      herd.value = String(p.sheepCount);
      $(doc, 'herd-size-out').textContent = String(p.sheepCount);
    }
    const obst = $<HTMLInputElement>(doc, 'obst-freq');
    const shown = String(p.obstacleRandom ? Math.min(sim.obstacleGroups, +obst.max) : p.obstacleFreq);
    const dragging = doc.activeElement === obst && obst.value !== shown;
    if (!dragging && obst.value !== shown) obst.value = shown;
    const txt = dragging ? obst.value : shown + (p.obstacleRandom ? ' · random' : '');
    const oo = $(doc, 'obst-freq-out');
    if (oo.textContent !== txt) oo.textContent = txt;
    const lo = $(doc, 'layout-out');
    if (lo.textContent !== sim.layout) lo.textContent = sim.layout;
    let sum = 0;
    for (const q of sheep) sum += q.stress;
    const bar = stressBar(sheep.length ? sum / sheep.length : 0);
    const fill = $(doc, 'stress-fill');
    fill.style.width = bar.width;
    fill.style.background = bar.color;
    if (s.mode === 'assault') {
      const st = $(doc, 'assault-status');
      const text = this.game.view.assault.status;
      if (st.textContent !== text) st.textContent = text;
    }
    // the timer's second time: the recorded game's length, while it is watched and while its course is played (owner 2026-11-26)
    const b = this.bench;
    this.score.recordedTicks = this.replay?.recordedTicks ?? (b && b.mode === s.mode && b.seed === s.seed && b.upright === s.upright && b.flock === s.flock ? b.ticks : null);
    this.score.frame(sim);
    this.restWhenDone(sim as unknown as Parameters<App['restWhenDone']>[0]);
    this.boardsWhenHome(sim as unknown as Parameters<App['boardsWhenHome']>[0]);
    if (this.sheepCard.isOpen && (!s.paused || this.startOpen)) this.sheepCard.close(); // anything else that resumed the game
    this.sheepCard.frame();
    this.talkFrame();
    this.demo.frame();
    this.replay?.frame();
    // while a tutorial plays the library and the day's board are off (owner 2026-11-29; game.css `body.lesson-on`)
    const lessonOn = !!this.replay?.inLesson;
    if (lessonOn !== this.lessonOn) this.doc.body.classList.toggle('lesson-on', (this.lessonOn = lessonOn));
    this.oweWhileLesson();
    this.sound.frame(delta);
  }

  /** `?cam=` picks the starting camera. */
  setCamera(cam: string | null): void {
    this.game.view.rig.set(isCam(cam) ? cam : this.homeCam);
  }
}
