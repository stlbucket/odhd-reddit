import type { Rng } from '../core/rng';

/**
 * THE EASTER EGGS (owner 2026-11-26): two games no button begins now (owner 2026-11-27: the buttons are gone; the code stays). Each is a
 * normal game of the mode being played, on a new course, but for the dog, who is chaos. He runs where he likes: one
 * run after another, each in a direction of his own, along an arc of his own, for a time of his own (the sim's
 * `run_off`, which only the eggs give; app.ts `frame` draws the next as one ends). More often than not he sets off
 * toward a sheep, but not always. No command means anything to him.
 *   corgi  the sheep are a little more skittish than they are and he a little more aggressive (`CORGI_PARAMS`).
 *   pug    no sheep takes any notice of him (`PUG_PARAMS`).
 * Both play on the sim's settings changed, so a game of either is one "played on changed settings": it is not kept,
 * captured or sent anywhere. Neither changes how any other game plays, so neither changes `SIM_VERSION`. DOM-free.
 */
export type Egg = 'corgi' | 'pug';

export const EGG_NAME: Record<Egg, string> = { corgi: 'CORGI MODE', pug: 'PUG MODE' };

/** The commands the eggs' dogs do not take: the ones a pad's main buttons give. Anything else (the recall, the special buttons) they take as given. */
export const CORGI_COMMANDS: readonly string[] = ['come_by', 'away', 'walk_on', 'easy', 'lie_down', 'stay_there'];

/** An egg's dog takes no notice of this command: he is running already (`eggRuns`), and goes on. */
export function eggIgnores(cmd: string): boolean {
  return CORGI_COMMANDS.includes(cmd);
}

/** A run lasts between these, seconds… */
export const CORGI_RUN_MIN = 0.4;
export const CORGI_RUN_MAX = 2.6;
/** …and bends by up to this either way, radians a second (at a corgi's pace, a circle some 50 px across at the tightest). */
export const CORGI_TURN_MAX = 2.6;
/** Of his runs, the share that set off toward a sheep, and how far to either side of her he may be aiming, radians. The rest go any way at all. */
export const CORGI_TO_SHEEP = 0.65;
export const CORGI_AIM_OFF = 0.45;

type At = { x: number; y: number };

/**
 * The dog's next run: the way he sets off (radians), how that way turns as he goes (radians a second, either hand)
 * and for how long (seconds). `sheep`: where the sheep still on the field are. Most runs set off toward one of them,
 * any one, near or far. It draws the same number of times whatever it decides.
 */
export function eggRuns(rng: Rng, dog: At, sheep: readonly At[]): { angle: number; turn: number; time: number } {
  const any = rng.next() * 2 * Math.PI;
  const toSheep = rng.next() < CORGI_TO_SHEEP;
  const pick = rng.next();
  const off = (rng.next() * 2 - 1) * CORGI_AIM_OFF;
  const turn = (rng.next() * 2 - 1) * CORGI_TURN_MAX;
  const time = CORGI_RUN_MIN + rng.next() * (CORGI_RUN_MAX - CORGI_RUN_MIN);
  let angle = any;
  if (toSheep && sheep.length) {
    const her = sheep[Math.min(sheep.length - 1, Math.floor(pick * sheep.length))]!;
    angle = Math.atan2(her.y - dog.y, her.x - dog.x) + off;
  }
  return { angle, turn, time };
}

/**
 * The sim's settings for a corgi, each a little off the game's own. The sheep are more skittish: they feel him from
 * further off (flee radius 120 → 145), mind him sooner (boldness hold 0.5 → 0.38), and panic far sooner (panic threshold 0.7 → 0.45) and bolt harder when
 * they do (panic sprint 1.4 → 1.8 × their top pace). Only his stare straight ahead, close to, is as much as that: it is
 * the sheep he runs right into that panic, some 75 px in front of him and nearer, not the ones he passes.
 * He is more aggressive: quicker (110 → 130 px/s) and with more of a stare all round him (ambient 0.2 → 0.3).
 * And no number of strikes ends the game (`strikeMax` 0: a run cannot bust): it is none of the player's doing, so it runs on.
 */
export const CORGI_PARAMS: Readonly<Record<string, number>> = { R_flee: 145, boldnessTheta: 0.38, panicThreshold: 0.45, panicMult: 1.8, dogVMax: 130, ambient: 0.3, strikeMax: 0 };

/**
 * The sim's settings for a pug: his eye reaches nowhere (flock.ts `flee`: no sheep is ever inside his flee radius, so
 * none feels him, and no special sheep or ram is ever in his reach), no sheep hears his bark, and any that did feel
 * him would be far too bold to mind.
 */
export const PUG_PARAMS: Readonly<Record<string, number>> = { R_flee: 0.001, barkSpike: 0, boldnessTheta: 1e6, protestProb: 0 };

export const EGG_PARAMS: Record<Egg, Readonly<Record<string, number>>> = { corgi: CORGI_PARAMS, pug: PUG_PARAMS };
