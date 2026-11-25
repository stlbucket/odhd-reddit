import type { FixedStepLoop } from '../core/loop';
import { isMode, type Mode } from './modes';
import { Session, type Body, type SessionState } from './session';
import { View } from './view';
import type { Models } from './view/models';

/**
 * Ties the session (sim + fixed-step loop, src/game/session.ts) and the view together. `main.ts`
 * drives it from the animation loop; tests drive it tick by
 * tick with `runTicks` (a seeded replay: same seed + ticks = same state).
 */
export class Game {
  readonly session: Session;
  readonly view: View;

  constructor(opts: { mode: Mode; seed: number; models: Models; dom: HTMLElement; aspect: number; coarse: boolean; upright?: boolean }) {
    this.session = new Session(opts.mode, opts.seed, opts.upright ?? false);
    this.view = new View(opts.models, this.session, opts.dom, opts.aspect, opts.coarse);
    this.view.update(0, 0);
  }

  get loop(): FixedStepLoop {
    return this.session.loop;
  }

  get seed(): number {
    return this.session.seed;
  }

  get sim() {
    return this.session.sim;
  }

  /** Start over from `seed` (and `mode`, if one is named): a fresh sim at tick 0, and the run-start intro. */
  reset(seed: number = this.seed, mode?: string): void {
    if (isMode(mode) && mode !== this.session.mode) this.session.setMode(mode, seed);
    else this.session.reset(seed);
    this.view.startIntro();
    this.view.update(0, 0);
  }

  /** Real-time frame: advance by `elapsed` seconds in fixed ticks, then pose the view. */
  frame(elapsed: number): void {
    this.view.deterministic = false;
    this.session.advance(elapsed);
    this.view.update(elapsed, this.session.paused || this.session.holding || this.session.waiting ? 0 : elapsed);
  }

  /** Deterministic: run exactly `n` ticks, then pose the view. */
  runTicks(n: number): void {
    this.view.deterministic = true;
    this.session.runTicks(n);
    const dt = n * this.session.loop.step;
    this.view.update(dt, dt);
  }

  bodies(): Body[] {
    return this.session.bodies();
  }

  state(): SessionState {
    return this.session.state();
  }
}
