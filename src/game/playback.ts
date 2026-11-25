import type { Recording } from './recording';
import { fingerprintOf, SIM_VERSION } from './runlog';
import type { Session, TickDriver } from './session';

/**
 * The recorded-game player (issue #46): plays a recording into the live session at the game's own speed, so the
 * picture, the sound and the score are the game's own. `start` begins the recording's game on a new sim; from then on
 * the session asks it at each end of every fixed tick (session.ts `TickDriver`), however many ticks a frame steps and
 * whatever the pause does, and it gives each input before the tick it was recorded on: the same point `replayRun`
 * gives it at, through the same `Session.applyInput`. After the recording's last tick it compares the game's
 * fingerprint with the recording's.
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
  private next = 0;

  constructor(
    private readonly session: Session,
    readonly recording: Recording,
    private readonly onChange: (p: Playback) => void = () => {},
  ) {}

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
    this.state = 'taken';
    this.onChange(this);
  }
}
