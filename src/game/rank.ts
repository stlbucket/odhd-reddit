import type { Mode } from './modes';
import { Session } from './session';
import { RANK_KEYS, RANKS } from './sim/settings';

/**
 * The title a score earns on a course: the one copy of the rule, for the page (the end card, the "played" popup) and
 * for a server that lists scores (reddit/docs/plan.md, M6: each row of the day's board names its title). It is the
 * sim's own `rank()`, for a score that is not the run's: the score as a share of the course's reference run, against
 * the `rank…` thresholds of the sim's params. Pure and DOM-free.
 */
export interface Ranked {
  p: Record<string, number>;
  run: { reference: number };
}

/** The rank `score` earns on the course `sim` is on: '' where there is no reference. */
export function rankName(sim: Ranked, score: number): string {
  if (!(sim.run.reference > 0)) return '';
  const pct = score / sim.run.reference;
  let i = 0;
  RANK_KEYS.forEach((k: string, j: number) => {
    if (pct >= (sim.p[k] ?? Infinity)) i = j + 1;
  });
  return String(RANKS[i] ?? '');
}

/**
 * The titles of one course, for scores that were played elsewhere: the course is laid once (a new sim, never
 * advanced) for its reference run, and the answer names the title of any score on it.
 */
export function courseTitles(mode: Mode, seed: number, upright: boolean, sheep?: number): (score: number) => string {
  const sim = new Session(mode, seed, upright, sheep).sim as unknown as Ranked;
  const on: Ranked = { p: sim.p, run: { reference: sim.run.reference } };
  return (score) => rankName(on, score);
}
