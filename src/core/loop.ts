/**
 * Fixed-timestep game loop (accumulator pattern). Simulation always advances in `step`-sized
 * ticks, so physics and gameplay behave the same at 30, 60 or 144 Hz displays; rendering happens
 * once per animation frame with `alpha` (0..1) to interpolate between the last two ticks.
 *
 * Pure logic, no DOM: `advance()` is driven by `requestAnimationFrame` in `main.ts`, by the
 * smoke runner (one tick per frame, deterministic) and by tests.
 */
export interface LoopOptions {
  /** Seconds per simulation tick (default 1/60). */
  step?: number;
  /** Most ticks per frame; extra time is dropped so a slow device never spirals (default 5). */
  maxTicks?: number;
}

export class FixedStepLoop {
  readonly step: number;
  readonly maxTicks: number;
  /** Ticks simulated since `reset()`. */
  tick = 0;
  /** Seconds of real time dropped because a frame needed more than `maxTicks` ticks. */
  dropped = 0;
  private acc = 0;

  constructor(opts: LoopOptions = {}) {
    this.step = opts.step ?? 1 / 60;
    this.maxTicks = opts.maxTicks ?? 5;
  }

  reset(): void {
    this.tick = 0;
    this.dropped = 0;
    this.acc = 0;
  }

  /**
   * Add `elapsed` seconds of real time and call `update(step, tick)` once per whole tick it
   * covers. Returns the interpolation factor for rendering.
   */
  advance(elapsed: number, update: (dt: number, tick: number) => void): number {
    if (!(elapsed > 0)) return this.acc / this.step;
    this.acc += elapsed;
    let ran = 0;
    while (this.acc >= this.step && ran < this.maxTicks) {
      update(this.step, this.tick);
      this.tick++;
      this.acc -= this.step;
      ran++;
    }
    if (this.acc >= this.step) {
      this.dropped += this.acc - (this.acc % this.step);
      this.acc %= this.step;
    }
    return this.acc / this.step;
  }

  /** Run exactly `n` ticks (smoke mode, `goTo`, tests): no real time involved. */
  runTicks(n: number, update: (dt: number, tick: number) => void): void {
    for (let i = 0; i < n; i++) {
      update(this.step, this.tick);
      this.tick++;
    }
  }
}
