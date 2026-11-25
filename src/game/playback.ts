import type { Recording } from './recording';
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

export class Playback implements TickDriver {
  state: PlaybackState = 'playing';
  /** The game's fingerprint at the recording's end (`exact`, `differs`). */
  endedAt = '';
  /** The command the game is stopped at, about to be given (`stops`); null while it runs. */
  pending: RunInput | null = null;
  private pendingAt = -1;
  /**
   * The opening of a game watched with stops: it holds on its first tick, nothing given, until `open` (the page
   * flashes the word and waits a moment first, src/ui/replay.ts). Real time before the first tick, so nothing of the
   * game changes.
   */
  opening = false;
  private next = 0;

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

  get waiting(): boolean {
    return this.opening || this.pending !== null;
  }

  /** The opening is over: the game goes on, or stops at once at a command on its first tick. */
  open(): void {
    if (!this.opening) return;
    this.opening = false;
    this.onChange(this);
  }

  /**
   * Whether the recording's `i`th input is one to stop at. Not the F key's end of the run, which is no command, and
   * not the that'll do the page itself gives as a game opens (app.ts `startMode`).
   */
  explains(i: number): boolean {
    const input = this.recording.log.inputs[i];
    if (!input || input[1] === 'finish') return false;
    return !(i === 0 && input[0] === 0 && input[1] === 'cmd' && input[2] === 'that_ll_do');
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
    if (!this.stopping || this.state !== 'playing' || this.pending || tick >= this.recording.log.ticks) return;
    const inputs = this.recording.log.inputs;
    for (let i = this.next; i < inputs.length && inputs[i]![0] <= tick; i++) {
      if (!this.explains(i)) continue;
      this.pending = inputs[i]!;
      this.pendingAt = i;
      this.onChange(this);
      return;
    }
  }

  /**
   * The watcher has seen the command the game is stopped at: it is given (with anything recorded before it on the
   * same tick), and the game goes on unless the next command lands on this tick too.
   */
  ack(): void {
    if (!this.pending || this.state !== 'playing') return;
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
    s.setMode(log.mode, log.seed);
    s.play(this);
    if (log.ticks <= 0) this.finish(); // (a run ended before its first tick)
    else {
      this.opening = this.stopping;
      this.look(0);
    }
    return null;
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
    else this.look(this.session.runTick + 1);
  }

  /** The recording's last tick was stepped: what was given after it (`replayRun` does the same), then the comparison. */
  private finish(): void {
    const s = this.session;
    this.give(this.recording.log.ticks);
    this.endedAt = fingerprintOf(s.bodies(), s.runLog().claimed);
    this.state = this.endedAt === this.recording.fingerprint ? 'exact' : 'differs';
    s.endPlayback(this);
    this.onChange(this);
  }

  taken(): void {
    if (this.state !== 'playing') return;
    this.pending = null;
    this.pendingAt = -1;
    this.opening = false;
    this.state = 'taken';
    this.onChange(this);
  }
}
