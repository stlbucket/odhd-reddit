import { FixedStepLoop } from '../core/loop';
import { type Mode, modeParams } from './modes';
import { fingerprintOf, type RunInput, type RunLog, SIM_VERSION } from './runlog';
import { assault, assaultBattleStations, assaultReset, assaultStandDown, assaultStep, AutoHandler, FlockSim } from './sim';

/**
 * One game of Sheep without any rendering: the mode's params, the FlockSim, the fixed-step loop
 * and the per-tick extras the prototype pages ran in their loop (web/sheep/3d*.html §4):
 *   demo   the AutoHandler issues the dog's commands, BEFORE sim.step (lib/sheep-demo-ui.js)
 *   assault assaultStep runs AFTER sim.step (3d-assault.html; the one thing besides the sim that
 *          writes sim state, by design of the prototype)
 * The view (src/game/view/) and the UI (src/ui/) only read it, and talk to the dog through
 * `issue()`, the pad's own vocabulary. DOM-free and three-free, so Vitest runs it in Node.
 *
 * It also records the run (runlog.ts): every input that changes the sim, with the tick of the run it landed on.
 * The recording is made here, at the session's own entry points (`issue`, `heelNip`, `takeThis`…) and for the demo
 * handler's calls, and NOT in the `sim.setCommand` wrapper: the sim calls its own `setCommand` from inside a tick
 * (take this, get in's lie down, the recall at a reseed), and a replay must not give those a second time.
 */

/** Pad buttons that are not plain sim verbs: [verb, setCommand opts] (3d.html §3 VARIANTS). */
export const VARIANTS: Record<string, [string, { easy?: boolean; side?: number; push?: boolean; pace?: number }]> = {
  walk_on_drive: ['walk_on', { push: false }], // the shepherd pad's walk on off an easy: the full drive, never the short push
  come_by_easy: ['come_by', { easy: true }],
  away_easy: ['away', { easy: true }],
  come_by_pace_1: ['come_by', { easy: true, pace: 1 }], // the arcade pad's easy and steady on a come by (the controls popup's animation)
  come_by_pace_2: ['come_by', { easy: true, pace: 2 }],
  lie_down_left: ['lie_down', { side: -1 }],
  lie_down_right: ['lie_down', { side: 1 }],
};

/** An impulse riding a command: Shift = bark, Alt = lean (3d.html flavorOf). */
export type Flavor = 'bark' | 'lean';

export interface CommandOpts {
  easy?: boolean;
  side?: number;
  impulse?: Flavor;
  /** False: a walk on given on easy is the full drive, not the short push. */
  push?: boolean;
  /** The arcade pad's Easy: 1 two thirds of full pace, 2 one third (sim `PACE_FRAC`). On an easy or a gentle flank. */
  pace?: number;
  /** Run off (the easter eggs): the way the dog runs, radians… */
  angle?: number;
  /** …how fast that way turns as he runs, radians a second (none: a straight line)… */
  turn?: number;
  /** …and for how long, seconds (none: the sim's own `RUN_OFF_TIME`). */
  time?: number;
}

/** Called with every command that reaches the dog (player and demo alike), before it lands. */
export type CommandListener = (sim: FlockSim, cmd: string, opts: CommandOpts) => void;

/** Called after every strike the sim is asked for: its reason and whether it counted. */
export type StrikeListener = (sim: FlockSim, reason: string, counted: boolean) => void;

/** What the pad shows as lit for the dog's live command (3d.html displayCommand). */
export function displayCommand(dog: { command: string; flankEasy?: boolean; lieSide?: number; bark?: unknown; shove?: unknown }, battle = false): string {
  if (battle) return 'battle_stations';
  if (dog.flankEasy && (dog.command === 'come_by' || dog.command === 'away')) return dog.command === 'come_by' ? 'come_by_easy' : 'away_easy';
  if (dog.shove) return 'shove'; // a shove (about 2 s) rides on the command, which it does not change
  if (dog.bark) return 'bark'; //   …and so does a bark's burst (about 1 s)
  if (dog.command === 'lie_down' && dog.lieSide) return dog.lieSide < 0 ? 'lie_down_left' : 'lie_down_right';
  return dog.command;
}

export interface SessionState {
  seed: number;
  tick: number;
  mode: Mode;
  score: number;
  penned: number;
  sheep: number;
  finished: boolean;
  won: boolean;
  bust: boolean;
  command: string;
  demo: boolean;
  dog: [number, number];
  /** Assault only: what the wolves have done so far. */
  assault?: { teams: number; rounds: number; killed: number; wolvesDead: number };
}

export interface Body {
  name: string;
  position: [number, number, number];
}

/**
 * What plays a recorded game into a live session (playback.ts): asked at each end of every fixed tick, and told when
 * the session is taken from it (a press from the player, the demo, a new course).
 */
export interface TickDriver {
  /** Before the tick is stepped: the moment a recorded input lands (runlog.ts `RunInput`). */
  beforeTick(): void;
  /** After it was stepped; `session.runTick` still counts the ticks before it. */
  afterTick(): void;
  taken(): void;
  /** It has stopped the game before the next tick and waits for the watcher (a demo's or a tutorial's stop at a command). */
  readonly waiting: boolean;
}

/** A finished run as it was kept: its log and the fingerprint of where the live game stood (runlog.ts `fingerprintOf`). */
export interface KeptRun {
  log: RunLog;
  fingerprint: string;
}

export class Session {
  mode: Mode;
  params: Record<string, unknown>;
  sim: FlockSim;
  readonly loop: FixedStepLoop;
  /** The demo handler (sim/auto.ts) and whether it is driving. */
  readonly auto = new AutoHandler(undefined);
  demo = false;
  /** The run the demo handler touched (never saved as a best). */
  demoRun: unknown = null;
  /** The pad's pause (P): the sim stands still, the camera stays live. */
  paused = false;
  /** Seconds of played (unpaused) time since the page loaded: the view's animation clock. */
  clock = 0;
  private demoSeenRun: unknown = null;
  /** The last run that finished, kept until the next one does (`watch last run`, and the capture button while a recorded game plays: src/ui/replay.ts). Not a run a recording was played into. */
  lastRun: KeptRun | null = null;
  /** The run a recorded game was played into (playback.ts): like a demo's it is never a best, and it is never kept or sent anywhere. */
  playbackRun: unknown = null;
  private driver: TickDriver | null = null;
  /** The driver is giving a recorded input: it is not the player taking the dog back. */
  private driving = false;
  private runKept = false;
  // ---- the run's record (runlog.ts) ----
  private inputs: RunInput[] = [];
  /** The loop tick the run began on: `restart` and `setSeed` begin a run without putting the loop back to 0. */
  private runStart = 0;
  private runFresh = true;
  private runDemo = false;
  private runTuned = false;
  /** The field the course being played was laid on (`upright` may have been changed since, for the next course). */
  private fieldUpright: boolean;
  /**
   * The flock the course being played was laid with, when that is not the game's own size (the day's Pasture,
   * daily.ts); null: the game's own. It is part of which course this is, so it goes into the run's log (`sheep`).
   */
  flock: number | null;
  /** The demo handler is giving its commands (step): what reaches the sim now is recorded as its presses. */
  private autoDriving = false;
  private readonly commandListeners: CommandListener[] = [];
  private readonly simListeners: ((sim: FlockSim) => void)[] = [];
  private readonly strikeListeners: StrikeListener[] = [];

  /**
   * `upright`: the upright field (modes.ts UPRIGHT_FIELD). It is read when a course's params are made (here and in
   * `setMode`), so setting it changes the field from the next `setMode` on, never the course being played.
   * `sheep`: a flock of that size in place of the game's own (`flock`).
   */
  constructor(
    mode: Mode,
    seed: number,
    public upright = false,
    sheep?: number,
  ) {
    this.mode = mode;
    this.fieldUpright = upright;
    this.flock = sheep ?? null;
    this.params = modeParams(mode, seed, upright, sheep);
    const dt = Number(this.params.dt) || 1 / 60;
    const maxDelta = Number(this.params.maxFrameDelta) || 0.25;
    // The prototype stepped every whole tick a (clamped) frame covered: no ticks dropped.
    this.loop = new FixedStepLoop({ step: dt, maxTicks: Math.ceil(maxDelta / dt) + 1 });
    this.sim = this.makeSim();
    this.beginRun(true);
  }

  get seed(): number {
    return this.sim.seed as number;
  }

  get tick(): number {
    return this.loop.tick;
  }

  /** Ticks played since the run began (`runLog().ticks`). */
  get runTick(): number {
    return this.loop.tick - this.runStart;
  }

  /** Inputs recorded in this run so far (`runLog().inputs.length`, without the copy): the page reads it every frame (src/ui/day-run.ts). */
  get inputCount(): number {
    return this.inputs.length;
  }

  /** Every command given (pad, keys, demo): the pad flashes its name from here. */
  onCommand(fn: CommandListener): void {
    this.commandListeners.push(fn);
  }

  /** Every strike (a sheep injured, the flock panicked, a fence slam, a mortar kill): the sound listens here. */
  onStrike(fn: StrikeListener): void {
    this.strikeListeners.push(fn);
  }

  /** A new FlockSim replaced the old one (mode change, replay). */
  onSim(fn: (sim: FlockSim) => void): void {
    this.simListeners.push(fn);
  }

  private makeSim(): FlockSim {
    const sim = new FlockSim(this.params);
    const set0 = sim.setCommand.bind(sim) as (cmd: string, opts?: CommandOpts) => false | undefined;
    // the demo handler talks to the sim directly (auto.ts: setCommand and heelNip): its presses are recorded here, and
    // only the outermost call, never a command the sim gives itself inside one
    let depth = 0;
    sim.setCommand = (cmd: string, opts: CommandOpts = {}) => {
      if (this.autoDriving && depth === 0) this.recordCommand(cmd, opts);
      for (const fn of this.commandListeners) fn(sim, cmd, opts);
      depth++;
      try {
        return set0(cmd, opts);
      } finally {
        depth--;
      }
    };
    const nip0 = sim.heelNip.bind(sim) as () => boolean;
    sim.heelNip = () => {
      if (this.autoDriving && depth === 0) this.record('nip');
      depth++;
      try {
        return nip0();
      } finally {
        depth--;
      }
    };
    // strikes come from inside the sim (and the assault's mortars): wrapped like setCommand, the result unchanged
    const strike0 = sim.strike.bind(sim) as (reason: string, x: number, y: number) => boolean;
    sim.strike = (reason: string, x: number, y: number) => {
      const counted = strike0(reason, x, y);
      for (const fn of this.strikeListeners) fn(sim, reason, counted);
      return counted;
    };
    if (this.mode === 'assault') assaultReset(sim);
    return sim;
  }

  private replaceSim(): void {
    this.stopPlayback();
    this.sim = this.makeSim();
    this.loop.reset();
    this.auto.reset();
    this.beginRun(true);
    for (const fn of this.simListeners) fn(this.sim);
  }

  /** A fresh sim of `mode` on `seed`, tick 0 (start menu). `sheep`: a flock of that size in place of the game's own (`flock`). */
  setMode(mode: Mode, seed: number, sheep?: number): void {
    this.mode = mode;
    this.fieldUpright = this.upright;
    this.flock = sheep ?? null;
    this.params = modeParams(mode, seed, this.upright, sheep);
    this.replaceSim();
  }

  /**
   * A fresh sim on `seed` at tick 0, same mode, field and params (changed by hand or not): deterministic (replays).
   * Everything that begins another run comes here or to `setMode` (`respawn`, `restart`, `setSeed`), so every run
   * begins as a page load's does and its log replays (issue #46; before, those three re-laid the course on the same
   * sim, which carried things over from the run before, and such a run did not replay).
   */
  reset(seed = this.seed): void {
    this.params.seed = seed >>> 0;
    this.replaceSim();
  }

  /** HOOKS.respawn: lay the course again from params.seed, on a new sim (the herd and obstacle sliders, after they changed the params). */
  respawn(): void {
    this.reset(Number(this.params.seed));
  }

  /** Replay this course (R, the card's replay), on a new sim. */
  restart(): void {
    this.respawn();
    this.issue('that_ll_do');
  }

  /** Lay the course for `seed` (seed box, reseed, daily), on a new sim. */
  setSeed(seed: number): void {
    this.reset(seed);
    this.issue('that_ll_do');
  }

  /**
   * A pad command (3d.html issue(), plus 3d-assault.html's battle stations). False: nothing happened.
   * `bark`, `shove` and `stand` (was `lean`) are sim verbs of their own (owner 2026-11-19): bark and shove ride on
   * the live command for a moment, stand is held like lie down. They never take an impulse flavour.
   */
  issue(cmd: string, flavor?: Flavor, pace?: number): boolean {
    if (cmd === 'battle_stations') {
      if (this.mode !== 'assault') return false;
      this.record('cmd', cmd);
      for (const fn of this.commandListeners) fn(this.sim, cmd, {});
      return !!assaultBattleStations(this.sim);
    }
    if (this.mode === 'assault') assaultStandDown();
    const [verb, vopts] = VARIANTS[cmd] ?? [cmd, {}];
    const own = verb !== 'walk_on'; // only walk on (from easy) is an impulse; every other verb ignores a flavour
    const opts: CommandOpts = flavor && !own ? { ...vopts, impulse: flavor } : pace ? { ...vopts, pace } : vopts;
    this.recordCommand(verb, opts);
    return this.sim.setCommand(verb, opts) !== false; // false: the sim refused it (nothing to look back for, get out off a flank…)
  }

  /**
   * Run off (the easter eggs, src/ui/eggs.ts): the dog runs flat out along `angle` for a moment, then goes on with his
   * command. A corgi's has a `turn` (radians a second: he runs an arc) and a `time` (seconds) of its own.
   */
  runOff(angle: number, turn?: number, time?: number): void {
    const opts: CommandOpts = turn === undefined && time === undefined ? { angle } : { angle, turn: turn ?? 0, ...(time === undefined ? {} : { time }) };
    this.recordCommand('run_off', opts);
    this.sim.setCommand('run_off', opts);
  }

  /** Heel nip: the press of the ram's stand-off game, and nothing else (owner 2026-11-21: no nip outside it). False: no game is on. */
  heelNip(): boolean {
    if (!this.sim.standoff) return false;
    this.record('nip');
    return !!this.sim.heelNip();
  }

  /** Take This: the dog goes in on the golden ewe inside his Take This ring (two thirds of his pressure radius) and meets her. False: there is none. */
  takeThis(): boolean {
    this.record('takeThis');
    if (this.mode === 'assault') assaultStandDown();
    return !!this.sim.takeThis();
  }

  /** Turn: the press in the golden ewe's game, read off the marker going round her. False: no ring is live. */
  turn(): boolean {
    this.record('turn');
    return !!this.sim.turn();
  }

  /** Leave it: the dog lets go of the golden ewe he took (take this) and works the whole flock again. False: he has none. */
  leaveIt(): boolean {
    this.record('leaveIt');
    return !!this.sim.leaveIt();
  }

  /** Take these: the flocklet in reach becomes the dog's working flock. False: there is none. */
  takeThese(which = 0): boolean {
    this.record('takeThese', which);
    return !!this.sim.takeThese(which);
  }

  /** Get in: the dog runs across the weak spot of the flat group near him and splits it in two. False: nothing near him can be split. */
  getIn(): boolean {
    this.record('getIn');
    if (this.mode === 'assault') assaultStandDown();
    return !!this.sim.getIn();
  }

  /** Get in's pause for the choice is on: the sim holds still (FlockSim.choosing), and so does the view's animation clock. */
  get holding(): boolean {
    return !!this.sim.choosing();
  }

  /** Leave these: the dog works the whole flock again. False: he has no flocklet taken. */
  leaveThese(): boolean {
    this.record('leaveThese');
    return !!this.sim.leaveThese();
  }

  /**
   * The run is over: the dog is called off (that'll do), as the page does at a game's end (owner 2026-11-25). Not an
   * input of the run: its log ended where it finished (`keepFinished`), so nothing is recorded and a recorded game
   * that is being played is not taken. False: the run is still on.
   */
  callOff(): boolean {
    if (!(this.sim.run as { finished?: boolean }).finished) return false;
    this.sim.setCommand('that_ll_do');
    return true;
  }

  /** End the run as it stands (the F key): whatever is penned counts. */
  finishRun(): void {
    this.record('finish');
    this.sim.finishRun();
    this.keepFinished();
  }

  // ---- the run's record (runlog.ts) -----------------------------------------------------------------------------

  /**
   * A run begins here. Every caller has just built a new sim, so every run is `fresh`; the flag stays in the log as a
   * guard, and a way of beginning a run on a sim that has played one must pass false.
   */
  private beginRun(fresh: boolean): void {
    this.inputs = [];
    this.runStart = this.loop.tick;
    this.runFresh = fresh;
    this.runDemo = false;
    this.runTuned = this.tuned();
    this.runKept = false;
  }

  /**
   * Keep the run once it has finished (`lastRun`). Called between ticks only (after a frame's ticks, after `finishRun`),
   * where `runLog().ticks` is the number of ticks played: a replay of that many ticks stands exactly here.
   */
  private keepFinished(): void {
    if (this.runKept || !(this.sim.run as { finished?: boolean }).finished) return;
    this.runKept = true;
    if (this.playbackRun === this.sim.run) return;
    const log = this.runLog();
    this.lastRun = { log, fingerprint: fingerprintOf(this.bodies(), log.claimed) };
  }

  /**
   * The game on the page as it stands, finished or not (the capture button, owner 2026-11-27: a game is captured at
   * any moment, to keep the state of a bug). A finished one is the run that was kept; one still going is its log so
   * far, which replays to exactly here. Null while a recorded game is played into the session. Call it between ticks.
   */
  runNow(): KeptRun | null {
    if (this.playbackRun === this.sim.run) return null;
    if (this.runKept && this.lastRun) return this.lastRun;
    const log = this.runLog();
    return { log, fingerprint: fingerprintOf(this.bodies(), log.claimed) };
  }

  /** What `runNow`'s log would say of whether it replays (recording.ts `whyNotRecorded`), without making the log. Null while a recorded game is played into the session. */
  runMarks(): Pick<RunLog, 'fresh' | 'tuned'> | null {
    if (this.playbackRun === this.sim.run) return null;
    if (this.runKept && this.lastRun) return this.lastRun.log;
    if (!this.runTuned) this.runTuned = this.tuned();
    return { fresh: this.runFresh, tuned: this.runTuned };
  }

  // ---- a recorded game played into this session (playback.ts) ----------------------------------------------------

  /** Hand the run that just began to `driver`: it gives the inputs from here on, until the session is taken from it. */
  play(driver: TickDriver): void {
    this.stopPlayback();
    this.setDemo(false);
    this.driver = driver;
    this.playbackRun = this.sim.run;
    this.demoRun = this.sim.run; // never a best (src/ui/score.ts)
  }

  /** A recorded game is giving the inputs. */
  get playing(): boolean {
    return this.driver !== null;
  }

  /**
   * The recorded game has stopped at a command and waits for the watcher (playback.ts `stops`): no tick is stepped,
   * as while paused, until the driver lets go. The pad's own pause is separate.
   */
  get waiting(): boolean {
    return !!this.driver?.waiting;
  }

  /** Take the session from the driver, if one has it: the game goes on from where it stands. */
  stopPlayback(): void {
    const d = this.driver;
    if (!d) return;
    this.driver = null;
    d.taken();
  }

  /** The driver is done (the recording ran out): nobody is told. */
  endPlayback(driver: TickDriver): void {
    if (this.driver === driver) this.driver = null;
  }

  /** The params are no longer the mode's own for this seed and field (the dev drawer, the herd and obstacle sliders). */
  private tuned(): boolean {
    // `goal` is the sim's own: it writes where the seed put the pen's mouth into the params (placeGate)
    const own = (p: Record<string, unknown>) => JSON.stringify({ ...p, goal: undefined });
    return own(this.params) !== own(modeParams(this.mode, this.seed, this.fieldUpright, this.flock ?? undefined));
  }

  private record(kind: Exclude<RunInput[1], 'cmd' | 'takeThese'>): void;
  private record(kind: 'cmd', verb: string, opts?: CommandOpts): void;
  private record(kind: 'takeThese', which: number): void;
  private record(kind: RunInput[1], a?: string | number, opts?: CommandOpts): void {
    if (this.driver && !this.driving) this.stopPlayback(); // an input that is not the recording's: the player has the dog
    const tick = this.loop.tick - this.runStart;
    if (kind === 'cmd') this.inputs.push(opts ? [tick, kind, a as string, opts] : [tick, kind, a as string]);
    else if (kind === 'takeThese') this.inputs.push([tick, kind, a as number]);
    else this.inputs.push([tick, kind]);
  }

  /** A command as the sim gets it: the options are copied, and left out when there are none. */
  private recordCommand(verb: string, opts: CommandOpts): void {
    const clean = JSON.parse(JSON.stringify(opts)) as CommandOpts; // (no undefined, nothing shared with the caller)
    if (Object.keys(clean).length) this.record('cmd', verb, clean);
    else this.record('cmd', verb);
  }

  /**
   * The run so far, as plain JSON (runlog.ts): what `replayRun` needs to play it again and the score claimed for it.
   * `tuned` sticks: once the params were seen changed, the run stays marked.
   */
  runLog(): RunLog {
    if (!this.runTuned) this.runTuned = this.tuned();
    const sc = this.sim.score();
    return {
      simVersion: SIM_VERSION,
      mode: this.mode,
      seed: this.seed,
      upright: this.fieldUpright,
      ...(this.flock !== null ? { sheep: this.flock } : {}),
      fresh: this.runFresh,
      demo: this.runDemo,
      tuned: this.runTuned,
      ticks: this.loop.tick - this.runStart,
      inputs: this.inputs.map((i) => (i[1] === 'cmd' && i[3] ? [i[0], i[1], i[2], { ...i[3] }] : ([...i] as RunInput))),
      claimed: { score: sc.total, penned: sc.penned, finished: !!sc.finished, won: !!sc.won, bust: !!sc.bust },
    };
  }

  /**
   * One recorded input, given again: the same call the player's press or the demo handler made. The one copy of what
   * each input does, for `replayRun` (runlog.ts) and for a recorded game played into the live game (playback.ts).
   */
  applyInput(input: RunInput): void {
    const was = this.driving;
    this.driving = true;
    try {
      this.give(input);
    } finally {
      this.driving = was;
    }
  }

  private give(input: RunInput): void {
    switch (input[1]) {
      case 'cmd': {
        const [, , verb, opts = {}] = input;
        if (verb === 'battle_stations') {
          this.issue(verb);
          break;
        }
        if (this.mode === 'assault') assaultStandDown();
        this.recordCommand(verb, opts);
        this.sim.setCommand(verb, opts);
        break;
      }
      case 'nip':
        this.heelNip();
        break;
      case 'takeThis':
        this.takeThis();
        break;
      case 'turn':
        this.turn();
        break;
      case 'leaveIt':
        this.leaveIt();
        break;
      case 'takeThese':
        this.takeThese(input[2]);
        break;
      case 'getIn':
        this.getIn();
        break;
      case 'leaveThese':
        this.leaveThese();
        break;
      case 'finish':
        this.finishRun();
        break;
    }
  }

  /** Battle stations is live (assault). */
  get battle(): boolean {
    return this.mode === 'assault' && !!assault.battle;
  }

  /** One fixed tick: demo → sim → assault, in the prototype's order. */
  step(dt: number): void {
    this.driver?.beforeTick(); // (it may start nothing new: the sim below is the one it was handed)
    const sim = this.sim;
    if (this.demo) {
      if (sim.run !== this.demoSeenRun) {
        this.demoSeenRun = sim.run;
        this.auto.reset();
      }
      this.demoRun = sim.run;
      this.runDemo = true;
      this.autoDriving = true;
      try {
        this.auto.step(sim, dt);
      } finally {
        this.autoDriving = false;
      }
    }
    const held = this.holding; // get in's pause for the choice: the wolves hold still too
    sim.step(dt);
    if (this.mode === 'assault' && !held) assaultStep(sim, dt);
    this.driver?.afterTick();
    if (this.waiting) this.loop.halt(); // the next tick has a command to explain first: this frame steps no further
  }

  setDemo(on: boolean): void {
    if (on) this.stopPlayback();
    this.demo = on;
    if (on) this.auto.reset();
  }

  /** Real time: whole ticks of `elapsed` seconds (none while paused). */
  advance(elapsed: number): void {
    if (this.paused || this.waiting) return;
    this.loop.advance(elapsed, (dt) => this.step(dt));
    this.keepFinished();
    if (!this.holding) this.clock += elapsed;
  }

  /** Exactly `n` ticks (replays, tests), or as many as there are before a recorded game stops at a command (`waiting`). */
  runTicks(n: number): void {
    if (this.waiting) return;
    this.loop.runTicks(n, (dt) => this.step(dt));
    this.keepFinished();
    this.clock += n * this.loop.step;
  }

  /** Sheep and dog positions in world units (sim x → x, sim y → z): the state fingerprint. */
  bodies(): Body[] {
    const out: Body[] = this.sim.sheep.map((s: { pos: { x: number; y: number } }, i: number) => ({
      name: `sheep_${i}`,
      position: [s.pos.x, 0, s.pos.y],
    }));
    out.push({ name: 'dog', position: [this.sim.dog.pos.x, 0, this.sim.dog.pos.y] });
    return out;
  }

  state(): SessionState {
    const sim = this.sim;
    const sc = sim.score();
    const out: SessionState = {
      seed: this.seed,
      tick: this.loop.tick,
      mode: this.mode,
      score: sc.total,
      penned: sc.penned,
      sheep: sim.sheep.length,
      finished: !!sc.finished,
      won: !!sc.won,
      bust: !!sc.bust,
      command: displayCommand(sim.dog, this.battle),
      demo: this.demo,
      dog: [Math.round(sim.dog.pos.x * 10) / 10, Math.round(sim.dog.pos.y * 10) / 10],
    };
    if (this.mode === 'assault') {
      out.assault = { teams: assault.teams.length, rounds: assault.rounds, killed: assault.dead, wolvesDead: assault.wolvesDead };
    }
    return out;
  }
}
