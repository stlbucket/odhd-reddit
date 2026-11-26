import type { Rng } from '../core/rng';

/**
 * THE EASTER EGGS (owner 2026-11-26): two games the `+` button's popup offers beside a plain new game. Each is a
 * normal game of the mode being played, on a new course, but for the dog:
 *   corgi  of every ten commands he does three, takes three for nothing at all, takes two for some other command and
 *          at two runs off in a direction of his own (the sim's `run_off`, which only he is ever given). It is the
 *          page that draws it (app.ts `issue`), before the session hears anything, so the run's log holds what he
 *          did and replays as any other.
 *   pug    he never listens: every command sends him off in a direction of his own (`run_off` again), and no sheep
 *          takes any notice of him. That is the sim's own settings (`PUG_PARAMS`), so the run is one "played on
 *          changed settings": it is not kept, captured or sent anywhere.
 * Neither changes how any other game plays, so neither changes `SIM_VERSION`. DOM-free.
 */
export type Egg = 'corgi' | 'pug';

export const EGG_NAME: Record<Egg, string> = { corgi: 'CORGI MODE', pug: 'PUG MODE' };

/** Of a corgi's answers to a command: how many are the command, another command and a run-off. The rest are no answer at all. */
export const CORGI_RIGHT = 0.3;
export const CORGI_OTHER = 0.2;
export const CORGI_RUNS = 0.2;

/** The commands a corgi mixes up: the ones a pad's main buttons give. Anything else (the recall, the special buttons) he takes as given. */
export const CORGI_COMMANDS: readonly string[] = ['come_by', 'away', 'walk_on', 'easy', 'lie_down', 'stay_there'];

/** What a corgi makes of a command: it (`cmd` as given, or another), a run-off along `angle` (radians), or nothing. */
export type CorgiAnswer = { does: 'cmd'; cmd: string } | { does: 'run'; angle: number } | { does: 'nothing' };

export function corgiHears(cmd: string, rng: Rng): CorgiAnswer {
  if (!CORGI_COMMANDS.includes(cmd)) return { does: 'cmd', cmd };
  const draw = rng.next();
  if (draw < CORGI_RIGHT) return { does: 'cmd', cmd };
  if (draw < CORGI_RIGHT + CORGI_OTHER) {
    const others = CORGI_COMMANDS.filter((c) => c !== cmd);
    return { does: 'cmd', cmd: others[rng.int(0, others.length - 1)]! };
  }
  if (draw < CORGI_RIGHT + CORGI_OTHER + CORGI_RUNS) return { does: 'run', angle: rng.next() * 2 * Math.PI };
  return { does: 'nothing' };
}

/** What a pug makes of a command: a run-off, every time. (The recall and the special buttons he takes as given, as a corgi does.) */
export function pugHears(cmd: string, rng: Rng): CorgiAnswer {
  if (!CORGI_COMMANDS.includes(cmd)) return { does: 'cmd', cmd };
  return { does: 'run', angle: rng.next() * 2 * Math.PI };
}

/**
 * The sim's settings for a pug: his eye reaches nowhere (flock.ts `flee`: no sheep is ever inside his flee radius, so
 * none feels him, and no special sheep or ram is ever in his reach), no sheep hears his bark, and any that did feel
 * him would be far too bold to mind.
 */
export const PUG_PARAMS: Readonly<Record<string, number>> = { R_flee: 0.001, barkSpike: 0, boldnessTheta: 1e6, protestProb: 0 };
