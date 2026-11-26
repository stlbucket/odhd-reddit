import type { Rng } from '../core/rng';

/**
 * THE EASTER EGGS (owner 2026-11-26): two games the `+` button's popup offers beside a plain new game. Each is a
 * normal game of the mode being played, on a new course, but for the dog:
 *   corgi  he answers every command with one drawn at random, the one he was given three times in ten. It is the
 *          page that draws it (app.ts `issue`), before the session hears anything, so the run's log holds what he
 *          did and replays as any other.
 *   pug    he does all he is told, and no sheep takes any notice of him. That is the sim's own settings (`PUG_PARAMS`),
 *          so the run is one "played on changed settings": it is not kept, captured or sent anywhere.
 * Neither changes the sim's code, so neither changes `SIM_VERSION`. DOM-free.
 */
export type Egg = 'corgi' | 'pug';

export const EGG_NAME: Record<Egg, string> = { corgi: 'CORGI MODE', pug: 'PUG MODE' };

/** How often the corgi does what he was told. */
export const CORGI_RIGHT = 0.3;

/** The commands a corgi mixes up: the ones a pad's main buttons give. Anything else (the recall, the special buttons) he takes as given. */
export const CORGI_COMMANDS: readonly string[] = ['come_by', 'away', 'walk_on', 'easy', 'lie_down', 'stay_there'];

/** What the corgi makes of a command: itself `CORGI_RIGHT` of the time, otherwise any of the others. */
export function corgiHears(cmd: string, rng: Rng): string {
  if (!CORGI_COMMANDS.includes(cmd)) return cmd;
  if (rng.next() < CORGI_RIGHT) return cmd;
  const others = CORGI_COMMANDS.filter((c) => c !== cmd);
  return others[rng.int(0, others.length - 1)]!;
}

/**
 * The sim's settings for a pug: his eye reaches nowhere (flock.ts `flee`: no sheep is ever inside his flee radius, so
 * none feels him, and no special sheep or ram is ever in his reach), no sheep hears his bark, and any that did feel
 * him would be far too bold to mind.
 */
export const PUG_PARAMS: Readonly<Record<string, number>> = { R_flee: 0.001, barkSpike: 0, boldnessTheta: 1e6, protestProb: 0 };
