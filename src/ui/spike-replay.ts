import type { Session } from '../game/session';
import { CHECKPOINT_TICKS, engineMathsProbe, judgeRun, mathsProbe, sessionFingerprint, type Checkpoint, type SpikeRun, type SpikeVerdict } from '../game/spike';

/**
 * THROWAWAY (reddit/docs/plan.md, Spike B; issue #44): M5 replaces it with the real run submission.
 *
 * Watches the live game and, the moment a run ends, hands the host its log with fingerprints of the live game: one of
 * where everything stood at the end, and one about every second of the run on the way there (`host.spikeRunEnded`).
 * The fingerprints are of the game the player's device actually played, not of a replay made on that device: the
 * question is whether a server's replay ends where the player's own game did. The host is also given a way to replay
 * the log on this device, for when the server disagrees: if this device's own replay ends where its game did, the log
 * is sound and the two engines differ; if not, the recorder is at fault.
 *
 * `frame` is called once a rendered frame, after the sim was advanced and before anything else that frame can give a
 * command. A checkpoint is taken only on a frame that moved the run on, so every input of that tick is still to come:
 * exactly the state `replayRun` hands its `watch` after the same number of ticks.
 */
/** The longest the replay on this device may hold the page still: it then answers for the checkpoints it reached. */
export const REPLAY_HERE_BUDGET_MS = 15_000;

export class SpikeReplay {
  private run: unknown = null;
  private lastTick = -1;
  private next = CHECKPOINT_TICKS;
  private checkpoints: Checkpoint[] = [];
  private ended = false;

  constructor(
    private readonly session: Session,
    private readonly report: (run: SpikeRun, replayHere: () => SpikeVerdict | null) => void,
  ) {}

  frame(): void {
    try {
      this.watch();
    } catch (error) {
      console.warn('[spike] the run was not reported:', error); // a spike never stops the game
      this.ended = true;
    }
  }

  private watch(): void {
    const s = this.session;
    const tick = s.runTick;
    if (s.sim.run !== this.run || tick < this.lastTick) {
      // a new run: a new sim, or the same one re-laid (restart, new)
      this.run = s.sim.run;
      this.lastTick = -1;
      this.next = CHECKPOINT_TICKS;
      this.checkpoints = [];
      this.ended = false;
    }
    if (this.ended) return;
    const moved = tick > this.lastTick;
    this.lastTick = tick;
    if ((s.sim.run as { finished?: boolean }).finished) {
      this.ended = true;
      const log = s.runLog();
      const run: SpikeRun = { log, fingerprint: sessionFingerprint(s), checkpoints: this.checkpoints, sheep: s.sim.sheep.length, maths: mathsProbe(), engineMaths: engineMathsProbe(), skipped: !log.fresh ? 'not-fresh' : log.tuned ? 'tuned' : null };
      console.info(`[spike] run ended: ${log.mode} seed ${log.seed}, ${run.sheep} sheep, ${log.ticks} ticks, ${log.inputs.length} inputs, score ${log.claimed.score}, fingerprint ${run.fingerprint}${run.skipped ? `, not to be sent (${run.skipped})` : ''}`);
      this.report(run, () => {
        const r = judgeRun(run, REPLAY_HERE_BUDGET_MS);
        return r.ok ? r.verdict : null;
      });
      return;
    }
    if (moved && tick >= this.next) {
      this.checkpoints.push([tick, sessionFingerprint(s)]);
      this.next = (Math.floor(tick / CHECKPOINT_TICKS) + 1) * CHECKPOINT_TICKS;
    }
  }
}
