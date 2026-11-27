import { CHECKPOINT_TICKS } from '../game/day-run';
import type { Session } from '../game/session';
import type { Host } from './host';

/**
 * The day's scored run, from the page's side (reddit/docs/plan.md, M5): watches the live game and tells the host
 * when the day's run has its first input from the player (the attempt is spent there, `runStart`), what the run has
 * come to every few seconds and when the page is hidden (`runCheckpoint`: a run closed mid-way counts as it stands),
 * and its whole log when it finishes (`runEnd`). On the website every one of those does nothing.
 *
 * `day` says whether the run that is up is the day's and free to begin: the day's number, or null (another course, a
 * recorded game being played, the day's run still held behind its "ready?" popup, the attempt spent already). It is
 * asked only until the run has started: from there the run is the scored one to its end.
 *
 * `frame` is called once a rendered frame, after the sim was advanced. The game never waits for a server: a start
 * that is refused, or never answered, only means nothing more is sent, and the run plays on as practice.
 */
export class DayRunSender {
  private run: unknown = null;
  private lastTick = -1;
  /** Inputs the run had before the player could give one (the page's own that'll do as the course is laid). */
  private baseline = 0;
  /** The day of the scored run under way, and the server's word on it (false: practice). */
  private scoring: { day: number; scored: Promise<boolean> } | null = null;
  private nextCheckpoint = CHECKPOINT_TICKS;
  private ended = false;
  /**
   * Settles once the last finished scored run has been handed in and answered (or was not sent at all): the day's
   * board is asked for after it, so the run is on it (played.ts). Never rejects.
   */
  sent: Promise<void> = Promise.resolve();

  constructor(
    private readonly session: Session,
    private readonly host: Pick<Host, 'runStart' | 'runCheckpoint' | 'runEnd'>,
    private readonly day: () => number | null,
  ) {}

  /** The scored run is under way (begun, not finished). */
  get live(): boolean {
    return this.scoring !== null && !this.ended;
  }

  frame(): void {
    try {
      this.watch();
    } catch (error) {
      console.warn('[run] the run was not reported:', error); // reporting a run never stops the game
      this.ended = true;
    }
  }

  /** The page is being hidden (it may never come back): store the run as it stands. */
  hidden(): void {
    if (!this.live) return;
    try {
      this.checkpoint();
    } catch (error) {
      console.warn('[run] the run was not stored:', error);
    }
  }

  private checkpoint(): void {
    const { day, scored } = this.scoring!;
    const log = this.session.runLog();
    void scored.then((yes) => {
      if (yes) this.host.runCheckpoint(day, log);
    });
  }

  private watch(): void {
    const s = this.session;
    const tick = s.runTick;
    if (s.sim.run !== this.run || tick < this.lastTick) {
      // a new run: a new sim, or the same one re-laid
      this.run = s.sim.run;
      this.baseline = s.inputCount;
      this.scoring = null;
      this.nextCheckpoint = CHECKPOINT_TICKS;
      this.ended = false;
    }
    this.lastTick = tick;
    if (this.ended) return;
    const finished = !!(s.sim.run as { finished?: boolean }).finished;
    if (!this.scoring) {
      const day = this.day();
      if (day === null) {
        this.baseline = s.inputCount; // not the day's, or not yet the player's: nothing given so far is theirs
        return;
      }
      if (s.inputCount <= this.baseline) return;
      // the player's first input: the attempt is spent here
      console.info(`[run] day ${day}: the scored run begins`);
      const scored = this.host.runStart(day).then(
        (yes) => yes === true,
        () => false,
      );
      this.scoring = { day, scored };
      void scored.then((yes) => {
        if (!yes) console.info(`[run] day ${day}: not a scored run (the attempt is spent, or there is no server to ask): practice`);
      });
    }
    if (finished) {
      this.ended = true;
      const { day, scored } = this.scoring;
      const log = s.runLog();
      this.sent = scored
        .then((yes) => (yes ? this.host.runEnd(day, log) : null))
        .then(
          (placed) => {
            if (!placed) return;
            console.info(placed.scored ? `[run] day ${day}: on the board, place ${placed.rank ?? '?'} of ${placed.of ?? '?'}, score ${log.claimed.score} (unverified)` : `[run] day ${day}: not on the board (${placed.reason ?? 'no reason given'})`);
          },
          (error: unknown) => console.warn('[run] the finished run was not sent:', error),
        );
      return;
    }
    if (tick >= this.nextCheckpoint) {
      this.nextCheckpoint = (Math.floor(tick / CHECKPOINT_TICKS) + 1) * CHECKPOINT_TICKS;
      this.checkpoint();
    }
  }
}
