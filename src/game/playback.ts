import { inputKey, type Moment } from './coach';
import { NO_STRIKE_STOP, TUTORIAL_BOARDS } from './modes';
import { firstCommandAt, isCommand, type Recording } from './recording';
import { fingerprintOf, SIM_VERSION } from './runlog';
import type { RunInput } from './runlog';
import type { Session, TickDriver } from './session';

/**
 * The recorded-game player (issue #46): plays a recording into the live session at the game's own speed, so the
 * picture, the sound and the score are the game's own. `start` begins the recording's game on a new sim; from then on
 * the session asks it at each end of every fixed tick (session.ts `TickDriver`), however many ticks a frame steps and
 * whatever the pause does, and it gives each input before the tick it was recorded on: the same point `replayRun`
 * gives it at, through the same `Session.applyInput`. After the recording's last tick it compares the game's
 * fingerprint with the recording's.
 *
 * `stops` (the demo and the tutorial, src/ui/replay.ts): before each command of the recording it stops the game
 * (`waiting`, which the session reads) with that command in `pending`, still not given, so whoever watches can be
 * told what it is and why it comes now from the game as it stands. `ack` gives it and lets the game go on. The stop
 * falls between two ticks and the command lands on the tick it was recorded on, so a game watched this way still
 * comes to the recording's fingerprint.
 *
 * With `stops` and `moments` it also stops at things that are not commands (`moment`). `'all'` (the demo): the first
 * time a bull turns a sheep aside, and each time a ram's or a bellwether's confrontation with the dog begins (the
 * sim's `interaction`), before any of it has played. A special sheep is spoken of nowhere else: there is no stop for
 * one that only comes near the dog (owner 2026-11-26). `'confront'` (the tutorial, owner 2026-11-25): the confrontations only. It sees them
 * after a tick, reading the sim and changing nothing, and `ack` lets the game go on. A game on a tutorials' board
 * (modes.ts `TUTORIAL_BOARDS`) also stops at each strike, the tick after it is given (owner 2026-11-29: a tutorial may be
 * there to show one, and says why it is bad; never on the Bulls' Field, `NO_STRIKE_STOP`), whichever of the two `moments` is; and, watched as a tutorial, it has no
 * stop for a confrontation (owner 2026-11-30): the heel nip's own stop says what a stand-off is. And it stops, as a
 * demo does, the first time a bull turns a sheep aside (owner 2026-11-30: the Bulls' Field; there the page ends the
 * tutorial at that stop and the player has the dog, src/ui/replay.ts). `repeat` says the command, or the
 * moment, the game is stopped at has been explained before in this game: the page then says only why it comes now.
 *
 * It behaves as the demo handler does: any input that is not its own takes the session from it (session.ts), the game
 * goes on from where it stands, and the run is never a best and never kept. No DOM: it runs in Node.
 */
export type PlaybackState =
  /** The recording is giving the inputs. */
  | 'playing'
  /** It ran to its end and the game stands exactly where the recorded one did. */
  | 'exact'
  /** It ran to its end somewhere else: a bug worth a report. */
  | 'differs'
  /** The player (or the demo, or a new course) took the game before the end. */
  | 'taken';

/**
 * The most of a game that is left to watch before its first command, once the opening is answered, in ticks (2 s;
 * owner 2026-11-25). A game watched with stops is run to here before it is shown.
 */
export const LEAD_TICKS = 120;

/** What a playback with `stops` stops at besides the commands: everything (`notice`), a ram's or a bellwether's confrontation only, or nothing. */
export type Moments = 'all' | 'confront' | 'none';

export class Playback implements TickDriver {
  state: PlaybackState = 'playing';
  /** The game's fingerprint at the recording's end (`exact`, `differs`). */
  endedAt = '';
  /** The command the game is stopped at, about to be given (`stops`); null while it runs. */
  pending: RunInput | null = null;
  private pendingAt = -1;
  /** What the game is stopped at that is no command (`stops`): a bull in the way, a confrontation begun. */
  moment: Moment | null = null;
  /** The command or the moment the game is stopped at was explained earlier in this game. */
  repeat = false;
  /** What has been explained: commands by `inputKey`, moments by their kind and the sheep's (`confront:ram`, `bull:bull`). */
  private readonly told = new Set<string>();
  /** `bull`, once one has turned a sheep aside. */
  private readonly near = new Set<string>();
  /** The sim's interaction as last seen: one that is not this one has just begun. */
  private metWith: unknown = null;
  /** The run's strikes as last seen: one more has just been given. */
  private strikes = 0;
  /**
   * The opening of a game watched with stops: it holds, nothing more given, until `open` (the page says what the game
   * is for first, and waits for `ok`: src/ui/replay.ts). Real time between two ticks, so nothing of the game changes.
   *
   * Before it holds, `start` runs the game unseen up to `LEAD_TICKS` before its first command (`lead`): what a
   * recording has before that is the player looking at the field, and whoever watches would wait through it. The
   * ticks are stepped as any others are, with the recording's inputs, so the game still comes to its fingerprint: the
   * recording is not cut, which would make it another game.
   */
  opening = false;
  /** The ticks `start` ran before the opening. */
  lead = 0;
  private next = 0;
  private withMoments: Moments = 'all';

  constructor(
    private readonly session: Session,
    readonly recording: Recording,
    private readonly onChange: (p: Playback) => void = () => {},
    /** Stop the game before each command until `ack`. */
    private stopping = false,
  ) {}

  get stops(): boolean {
    return this.stopping;
  }

  /** Switch the stops on or off while it plays; off lets go of the one it is at. */
  set stops(on: boolean) {
    this.stopping = on;
    if (!on) {
      this.opening = false;
      this.ack();
    }
  }

  /** With `stops`: what it stops at that is not a command (`moment`). */
  get moments(): Moments {
    return this.withMoments;
  }

  /** Change the stops at moments while it plays; it lets go of one it is at that it would no longer stop at. */
  set moments(which: Moments) {
    this.withMoments = which;
    if (this.moment && (which === 'none' || (which === 'confront' && this.moment.kind === 'bull'))) this.ack();
  }

  get waiting(): boolean {
    return this.opening || this.pending !== null || this.moment !== null;
  }

  /** The opening is over: the game goes on, or stops at once at a command on its first tick. */
  open(): void {
    if (!this.opening) return;
    this.opening = false;
    this.onChange(this);
  }

  /** Whether the recording's `i`th input is one to stop at (recording.ts `isCommand`). */
  explains(i: number): boolean {
    return isCommand(this.recording.log.inputs, i);
  }

  /** How many commands the recording stops at, and which of them `pending` is (from 1; 0 when none is). */
  get stopCount(): { at: number; of: number } {
    let of = 0;
    let at = 0;
    for (let i = 0; i < this.recording.log.inputs.length; i++) {
      if (!this.explains(i)) continue;
      of++;
      if (i === this.pendingAt) at = of;
    }
    return { at, of };
  }

  /** Stop before `tick`, the next to be stepped, if a command to explain lands on it. */
  private look(tick: number): void {
    if (!this.stopping || this.state !== 'playing' || this.pending || this.moment || tick >= this.recording.log.ticks) return;
    const inputs = this.recording.log.inputs;
    for (let i = this.next; i < inputs.length && inputs[i]![0] <= tick; i++) {
      if (!this.explains(i)) continue;
      this.pending = inputs[i]!;
      this.pendingAt = i;
      this.repeat = this.told.has(inputKey(this.pending));
      this.onChange(this);
      return;
    }
  }

  /**
   * After a tick: stop at a bull turning his first sheep aside, or else at a ram's or a bellwether's confrontation
   * that this tick began.
   */
  private notice(): void {
    if (this.state !== 'playing' || this.moment) return;
    const sim = this.session.sim;
    const it = (sim.interaction ?? null) as { i: number; kind: string } | null;
    const strikes = Number((sim.run as { strikes?: number }).strikes ?? 0);
    const struck = strikes > this.strikes;
    this.strikes = strikes;
    if (!this.stopping || this.withMoments === 'none') {
      this.metWith = it; // (watched as a replay: nothing to stop at, and no stop later for one already under way)
      return;
    }
    if (struck && TUTORIAL_BOARDS.includes(this.recording.log.mode) && !NO_STRIKE_STOP.includes(this.recording.log.mode)) return this.stopAt({ kind: 'strike', sheep: -1, of: 'strike' });
    // a bull turning his first sheep aside: in a demo, and in a tutorial on a tutorials' board (owner 2026-11-30: Bull
    // Stuff is there to show it)
    if (this.withMoments === 'all' || TUTORIAL_BOARDS.includes(this.recording.log.mode)) {
      const at = this.met();
      if (at) return this.stopAt(at);
    }
    const begun = it && it !== this.metWith;
    this.metWith = it;
    // a tutorial on a tutorials' board has no stop of its own for a confrontation (owner 2026-11-30): its one stop is
    // at the command that answers it, the heel nip, which says what the stand-off is too (coach.ts), as every command
    // of a tutorial is one popup with a button to press and no `ok`
    if (this.withMoments === 'confront' && TUTORIAL_BOARDS.includes(this.recording.log.mode)) return;
    if (begun && (it.kind === 'ram' || it.kind === 'bell')) this.stopAt({ kind: 'confront', sheep: it.i, of: it.kind });
  }

  /** A bull turning his first sheep aside. */
  private met(): Moment | null {
    const sim = this.session.sim;
    const sheep = sim.sheep as { pos: { x: number; y: number }; through?: unknown; down?: unknown; lost?: unknown }[];
    // a bull: the first time a sheep is inside the room the flock gives him, where he turns it aside (flock.ts obstacleForce)
    const bulls = (sim.bulls ?? []) as { x: number; y: number; r: number }[];
    if (bulls.length && !this.near.has('bull')) {
      const room = (sim.p.r_obstacle as number) + (sim.p.bullBerth as number);
      for (let i = 0; i < sheep.length; i++) {
        const s = sheep[i]!;
        if (s.through || s.down || s.lost) continue;
        if (!bulls.some((b) => (s.pos.x - b.x) * (s.pos.x - b.x) + (s.pos.y - b.y) * (s.pos.y - b.y) < (b.r + room) * (b.r + room))) continue;
        this.near.add('bull');
        return { kind: 'bull', sheep: i, of: 'bull' };
      }
    }
    return null;
  }

  private stopAt(moment: Moment): void {
    this.moment = moment;
    this.repeat = this.told.has(`${moment.kind}:${moment.of}`);
    this.onChange(this);
  }

  /**
   * The watcher has seen what the game is stopped at. A command: it is given (with anything recorded before it on the
   * same tick), and the game goes on unless the next command lands on this tick too.
   */
  ack(): void {
    if (this.state !== 'playing') return;
    if (this.moment) {
      // a moment: nothing to give. The game goes on unless the tick it was seen after had another, or the next has a command
      this.told.add(`${this.moment.kind}:${this.moment.of}`);
      this.moment = null;
      this.notice();
      if (!this.moment) this.look(this.session.runTick);
      this.onChange(this);
      return;
    }
    if (!this.pending) return;
    this.told.add(inputKey(this.pending));
    const upTo = this.pendingAt;
    this.pending = null;
    this.pendingAt = -1;
    const inputs = this.recording.log.inputs;
    while (this.next <= upTo) this.session.applyInput(inputs[this.next++]!);
    if (this.state !== 'playing') return; // (an input that ended the playback)
    this.look(this.session.runTick);
    this.onChange(this);
  }

  /** Why this session cannot play the recording, or null. */
  static refusal(session: Session, rec: Recording): string | null {
    const log = rec.log;
    if (log.simVersion !== SIM_VERSION) return `recorded on sim version ${String(log.simVersion)}, this is version ${SIM_VERSION}`;
    if (!log.fresh || log.tuned) return 'the recording is of a run that does not replay';
    if (log.upright !== session.upright) return `recorded on the ${log.upright ? 'upright' : 'landscape'} field, this page has the other`;
    return null;
  }

  /** Begin the recording's game on a new sim and take the inputs. Returns why not, or null when it is playing. */
  start(): string | null {
    const s = this.session;
    const log = this.recording.log;
    const no = Playback.refusal(s, this.recording);
    if (no) return no;
    s.setMode(log.mode, log.seed, log.sheep);
    s.play(this);
    if (log.ticks <= 0) this.finish(); // (a run ended before its first tick)
    else if (this.stopping) {
      const at = this.leadOf();
      if (at > 0) s.runTicks(at); // (fewer, if a bull or a confrontation stops it on the way)
      this.lead = s.runTick;
      this.opening = true;
      this.look(s.runTick);
    } else this.look(0);
    return null;
  }

  /** The tick a game watched with stops opens on: `LEAD_TICKS` before its first command, 0 when that is sooner or there is none. */
  leadOf(): number {
    const first = firstCommandAt(this.recording.log);
    return first < 0 ? 0 : Math.max(0, Math.min(first, this.recording.log.ticks - 1) - LEAD_TICKS);
  }

  /** Ticks of the recording played so far. */
  get ticks(): number {
    return this.state === 'playing' ? Math.min(this.session.runTick, this.recording.log.ticks) : this.state === 'taken' ? this.session.runTick : this.recording.log.ticks;
  }

  private give(upTo: number): void {
    const inputs = this.recording.log.inputs;
    while (this.next < inputs.length && inputs[this.next]![0] <= upTo) this.session.applyInput(inputs[this.next++]!);
  }

  beforeTick(): void {
    this.give(this.session.runTick);
  }

  afterTick(): void {
    if (this.session.runTick + 1 >= this.recording.log.ticks) this.finish();
    else {
      this.notice();
      this.look(this.session.runTick + 1);
    }
  }

  /** The recording's last tick was stepped: what was given after it (`replayRun` does the same), then the comparison. */
  private finish(): void {
    const s = this.session;
    this.give(this.recording.log.ticks);
    const ended = s.runLog().claimed;
    this.endedAt = fingerprintOf(s.bodies(), ended);
    // a run fetched from a board (host.ts `boardRun`) has no fingerprint: it is held to the result its log claims
    const claimed = this.recording.log.claimed;
    const same = this.recording.fingerprint ? this.endedAt === this.recording.fingerprint : ended.score === claimed.score && ended.penned === claimed.penned;
    this.state = same ? 'exact' : 'differs';
    s.endPlayback(this);
    this.onChange(this);
  }

  taken(): void {
    if (this.state !== 'playing') return;
    this.pending = null;
    this.pendingAt = -1;
    this.moment = null;
    this.opening = false;
    this.state = 'taken';
    this.onChange(this);
  }
}
