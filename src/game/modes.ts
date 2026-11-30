import { buildParams, SETTINGS } from './sim';

/**
 * The ways to play, one view (web/sheep/3d.html and the two pages that differ from it):
 *   pasture      3d.html: the open course; owner 2026-11-18: no drive gates on the 3D pasture
 *   competition  3d-competition.html: a clean field, 4–6 numbered gates in order, a small flock
 *   assault      3d-assault.html: the pasture plus wolf-mortar teams (sim/assault.ts)
 *   jerky        Sheep Jerky (owner 2026-11-20): the pasture with two or three of every special sheep in the flock
 *   standoff     Standoff City (owner 2026-11-21): the pasture with a flock of twenty rams and nothing else, there to test the stand-off game: every ram is a loner and stands the dog off readily
 *   golden       Gold Rush (owner 2026-11-21): the pasture with three groups of sheep, one large, one medium, one small, and one golden ewe in each
 *   lamb, black, bell, yearling
 *                the same shape as standoff for every other special sheep (owner 2026-11-21): the pasture with twenty of that kind and nothing else
 *                (lamb: ten ewes, a lamb beside each; black and yearling: five of the kind mixed into a flock of thirty, KIND_MIXED). Each is to get a game of its own, as the rams have the stand-off.
 *   tutorial     the Training Paddock (owner 2026-11-29): the board a tutorial is recorded on. A quarter of the pasture's area, five ewes
 *                in one group in the middle of it, and nothing else: no obstacle, no bull. No host's start menu offers it but `?dev-mode=1`'s, where a tutorial is recorded.
 *   tutorial2    the Training Field (owner 2026-11-29): the second tutorial's board. Half of the pasture's area, two groups of five ewes
 *                in the middle of it, apart from one another, and nothing else. Offered as the Training Paddock is.
 *   tutorial3    the Training Corners (owner 2026-11-29): the third tutorial's board. Half of the pasture's area, two groups of ten ewes,
 *                one in each corner of the wall opposite the gate, close to the fence, and nothing else. Offered as the Training Paddock is.
 *   tutorial4    the Ram's Paddock (owner 2026-11-30): the fourth tutorial's board. The Training Paddock, a quarter of the pasture's area,
 *                with six ewes and one ram in one group in the middle of it, and nothing else. The ram stands the dog off as readily as
 *                Standoff City's do. Offered as the Training Paddock is.
 *   tutorial5    the Bulls' Field (owner 2026-11-30): the fifth tutorial's board. The Training Corners, half of the pasture's area with a
 *                group of ten ewes in each far corner, and two bulls who cross the field, each on a walk of his own (sim/flock.ts
 *                CROSS_BULLS), a little quicker than a bull ambles elsewhere; no obstacle. Offered as the Training Paddock is.
 * Pasture and Competition are the two main games; the start menu sets the rest apart below them (`main`).
 */
export const MODES = ['pasture', 'competition', 'assault', 'jerky', 'standoff', 'golden', 'lamb', 'black', 'bell', 'yearling', 'tutorial', 'tutorial2', 'tutorial3', 'tutorial4', 'tutorial5'] as const;
export type Mode = (typeof MODES)[number];

export function isMode(v: unknown): v is Mode {
  return typeof v === 'string' && (MODES as readonly string[]).includes(v);
}

/** `?mode=` (or anything else) → a mode, or null when it names none. */
export function parseMode(v: string | null | undefined): Mode | null {
  return isMode(v) ? v : null;
}

/** The ScoreUI page key each prototype page used (part of every localStorage key). */
export const PAGE_KEY: Record<Mode, string> = {
  pasture: 'pasture-3d',
  competition: 'competition-3d',
  assault: 'assault-3d',
  jerky: 'jerky-3d',
  standoff: 'standoff-3d',
  golden: 'golden-3d',
  lamb: 'lamb-3d',
  black: 'black-3d',
  bell: 'bell-3d',
  yearling: 'yearling-3d',
  tutorial: 'tutorial-3d',
  tutorial2: 'tutorial2-3d',
  tutorial3: 'tutorial3-3d',
  tutorial4: 'tutorial4-3d',
  tutorial5: 'tutorial5-3d',
};

export interface ModeInfo {
  icon: string;
  title: string;
  blurb: string;
  go: string;
  /** Not playable yet: its start-menu card is greyed out and cannot be picked (`?mode=` still opens it, for development). */
  soon?: boolean;
  /** The top game: the card at the top of the start menu. Pasture alone (owner 2026-11-30); the rest sit below, under `more games`. */
  main?: boolean;
}

/** The one-kind games: the special sheep the flock is, or has mixed in (sim `flockKind`, `flockKindCount`). */
export const MODE_KIND: Partial<Record<Mode, string>> = { standoff: 'ram', lamb: 'lamb', black: 'black', bell: 'bell', yearling: 'yearling' };
/** The target games (owner 2026-11-21): over when every sheep of this kind is penned; any other sheep penned costs `targetStrayCost` (sim `targetKind`). */
export const MODE_TARGET: Partial<Record<Mode, string>> = { golden: 'golden', lamb: 'lamb', black: 'black', yearling: 'yearling' };
/** How many sheep a one-kind game's flock has. */
export const KIND_FLOCK = 20;
/** Black Sheep Row and Skittish Flats (owner 2026-11-21): a flock of ordinary ewes with this many of the kind mixed in, not a flock of nothing else. */
export const KIND_MIXED: Partial<Record<Mode, { flock: number; few: number }>> = { black: { flock: 30, few: 5 }, yearling: { flock: 30, few: 5 } };
/** Gold Rush: the sizes of its three groups, large, medium and small. Each has one golden ewe in it. */
export const GOLD_RUSH_GROUPS = [24, 12, 6] as const;

/** The start menu's cards (web/sheep/index.html; the 2D page's card is `PAGE_2D`, it is no mode of this game). */
/**
 * The 2D page (owner 2026-11-30): the original top-down canvas page, web/sheep/2d.html, which the build ships as it is
 * at `2d/` (vite.config.ts `proto2d`). A card of the start menu's `more games`, a link and not a mode.
 */
export const PAGE_2D = { href: '2d/index.html', icon: '🗺️', title: '2D', blurb: 'The original top-down field, with every debug overlay and the tuning levers.', go: 'play 2D →' } as const;

export const MODE_INFO: Record<Mode, ModeInfo> = {
  pasture: {
    icon: '🏞️',
    title: 'Pasture',
    blurb: 'Work the dog round the flock and take every sheep out of the pasture through the gate.',
    go: 'play Pasture →',
    main: true,
  },
  competition: {
    icon: '🏁',
    title: 'Competition',
    blurb: 'A clean trial field: take a small flock through four to six numbered gates, in order, then out of the field. Press the demo button to watch the dog run it.',
    go: 'play Competition →',
  },
  assault: {
    icon: '🐺',
    title: 'Assault',
    blurb: 'The wolves are on the hunt.',
    go: 'play Assault →',
  },
  jerky: {
    icon: '🥩',
    title: 'Sheep Jerky',
    blurb: 'The pasture with a flock full of characters: two or three each of the golden ewe, lamb, stubborn ram, black sheep, bellwether and skittish yearling.',
    go: 'play Sheep Jerky →',
  },
  standoff: {
    icon: '🐏',
    title: 'Standoff City',
    blurb: 'Twenty stubborn rams and not one ewe. Every ram that faces the dog down is a stand-off: time the heel nip on the bar to send him running.',
    go: 'play Standoff City →',
  },
  golden: {
    icon: '🪙',
    title: 'Gold Rush',
    blurb: 'Three groups of sheep, one large, one medium, one small, and a golden ewe in each, worth five ordinary sheep. Take This on one and time the Turn on the ring round her: green and she walks away from her group, red and she bolts through it. Take the three golden ewes out of the pasture and the game is over; every other sheep that goes out costs 10,000.',
    go: 'play Gold Rush →',
  },
  lamb: {
    icon: '🍼',
    title: 'The Nursery',
    blurb: 'Ten ewes, each with a lamb at her side. A lamb pays when it follows its mother straight out. Take This on a lamb and hit the Turn twice running to take it: 50,000. Take the ten lambs out of the pasture and the game is over; every ewe that goes out costs 10,000.',
    go: 'play The Nursery →',
  },
  black: {
    icon: '🌑',
    title: 'Black Sheep Row',
    blurb: 'Five nervous black sheep among twenty-five ewes, and each one that panics spooks her neighbours. Go easy. Take This on one and hit the Turn three times running to take her: 100,000. Take the five out of the pasture and the game is over; every ewe that goes out costs 10,000.',
    go: 'play Black Sheep Row →',
  },
  bell: {
    icon: '🔔',
    title: 'Bell Town',
    blurb: 'Twenty bellwethers: all leaders, no followers. Their own game is on its way.',
    go: 'play Bell Town →',
  },
  yearling: {
    icon: '🌾',
    title: 'Skittish Flats',
    blurb: 'Five yearlings among twenty-five ewes, bolting from much further off than the rest. They only pay if they go out calm. Take This on one and hit the Turn four times running to take her: 200,000. Take the five out of the pasture and the game is over; every ewe that goes out costs 10,000.',
    go: 'play Skittish Flats →',
  },
  tutorial: {
    icon: '🎓',
    title: 'Training Paddock',
    blurb: 'The board the tutorials are played on: a small field, five ewes in the middle of it, no obstacles and no bulls.',
    go: 'play Training Paddock →',
  },
  tutorial2: {
    icon: '🎓',
    title: 'Training Field',
    blurb: 'The board the second tutorial is played on: half a pasture, two groups of five ewes in the middle of it, apart from one another, no obstacles and no bulls.',
    go: 'play Training Field →',
  },
  tutorial3: {
    icon: '🎓',
    title: 'Training Corners',
    blurb: 'The board the third tutorial is played on: half a pasture, two groups of ten ewes, one in each far corner, close to the fence, no obstacles and no bulls.',
    go: 'play Training Corners →',
  },
  tutorial4: {
    icon: '🎓',
    title: "Ram's Paddock",
    blurb: 'The board the fourth tutorial is played on: the small field of the Training Paddock, six ewes and one ram in the middle of it, no obstacles and no bulls.',
    go: "play Ram's Paddock →",
  },
  tutorial5: {
    icon: '🎓',
    title: "Bulls' Field",
    blurb: 'The board the fifth tutorial is played on: the Training Corners, two groups of ten ewes, one in each far corner, and two bulls crossing the field, no obstacles.',
    go: "play Bulls' Field →",
  },
};

/**
 * The special sheep games are played on a field of about half the area (owner 2026-11-21): 0.7 of the pasture's width
 * and height. The cameras frame whatever field the sim has (view/camera.ts homePose, the top view), so everything on it
 * is drawn that much bigger. Sheep Jerky is the pasture with characters in the flock, and keeps the full field.
 */
export const SMALL_FIELD: readonly Mode[] = ['standoff', 'golden', 'lamb', 'black', 'bell', 'yearling'];
export const SMALL_FIELD_SCALE = 0.7;

/**
 * The upright field (Reddit's app holds its web view upright and the page cannot turn it: src/ui/host.ts,
 * reddit/docs/platform-notes.md): the shape of the screen left under the command pad, seen from straight above (the
 * top camera, the view the game opens in there). The gate is on any side, as on the pasture. The special sheep games
 * scale the field down like the pasture's (SMALL_FIELD_SCALE).
 */
/** The Training Paddock (owner 2026-11-29): a quarter of the pasture's area, so half its width and half its height, and a flock of five. */
export const TUTORIAL_FIELD_SCALE = 0.5;
export const TUTORIAL_FLOCK = 5;
/** The Training Field (owner 2026-11-29): half of the pasture's area, as the special sheep games' field is, and two groups of five, this far apart. */
export const TUTORIAL2_GROUPS = 2;
export const TUTORIAL2_GAP = 220;
/** The boards the tutorials are recorded on: games of no host's start menu, whose tutorials every host lists (src/ui/replay.ts `tutorials`). */
/** The Training Corners (owner 2026-11-29): half of the pasture's area too, and two groups of ten, each this far in from both fences of a far corner. */
export const TUTORIAL3_FLOCK = 10;
export const TUTORIAL3_INSET = 40;
/** The Ram's Paddock (owner 2026-11-30): the Training Paddock's field, and a flock of seven, one of them a ram. */
export const TUTORIAL4_FLOCK = 7;
/** The Bulls' Field (owner 2026-11-30): the Training Corners' field and flock, and this many bulls, always, crossing it. */
export const TUTORIAL5_BULLS = 2;
/** …and their pace there, px a second (16 everywhere else): quick enough that the first is in the flock's way shortly after the dog has moved both groups (owner 2026-11-30). */
export const TUTORIAL5_BULL_PACE = 24;
/** The tutorials' boards whose tutorial has no stop at a strike (owner 2026-11-30: Bull Stuff is not there to show one). */
export const NO_STRIKE_STOP: readonly Mode[] = ['tutorial5'];
export const TUTORIAL_BOARDS: readonly Mode[] = ['tutorial', 'tutorial2', 'tutorial3', 'tutorial4', 'tutorial5'];

export const UPRIGHT_FIELD = { canvasW: 790, canvasH: 850 } as const;

/**
 * Sim params (a fresh object: the sim writes into it, e.g. `goal`) for a mode and seed; `upright` lays the upright field.
 * `sheep`: a flock of that size in place of the game's own (the day's Pasture, src/game/daily.ts).
 */
export function modeParams(mode: Mode, seed: number, upright = false, sheep?: number): Record<string, unknown> {
  const p = buildParams(SETTINGS) as Record<string, unknown>;
  p.seed = seed >>> 0;
  p.randomSeedOnLoad = false;
  if (upright) Object.assign(p, UPRIGHT_FIELD);
  if (mode !== 'competition' && mode !== 'assault') p.driveGateMax = 0;
  if (mode !== 'pasture' || upright) p.sideObjectiveCount = 0; // owner 2026-11-21: only the pasture has side objectives for now; 2026-11-23: and not on Reddit (no popup, no score block there yet)
  const scale = mode === 'tutorial' || mode === 'tutorial4' ? TUTORIAL_FIELD_SCALE : mode === 'tutorial2' || mode === 'tutorial3' || mode === 'tutorial5' || SMALL_FIELD.includes(mode) ? SMALL_FIELD_SCALE : 1;
  if (scale !== 1) {
    p.canvasW = Math.round((Number(p.canvasW) * scale) / 10) * 10;
    p.canvasH = Math.round((Number(p.canvasH) * scale) / 10) * 10;
  }
  if (TUTORIAL_BOARDS.includes(mode)) {
    // five ewes in one group in the middle of the field, and nothing else on it; the Training Field has two such groups, apart
    // the Training Corners has two groups of ten, one in each far corner
    // the Bulls' Field is the Training Corners with two bulls crossing it
    const bulls = mode === 'tutorial5';
    const corners = mode === 'tutorial3' || bulls;
    const two = mode === 'tutorial2' || corners;
    const ram = mode === 'tutorial4';
    const each = corners ? TUTORIAL3_FLOCK : ram ? TUTORIAL4_FLOCK : TUTORIAL_FLOCK;
    p.sheepCount = each * (two ? TUTORIAL2_GROUPS : 1);
    p.specials = false; // plain ewes, every one
    p.spawnGroupLarge = each; // a group's size is given: no draw splits it
    if (two) p.spawnGroupMedium = each;
    p.spawnLayout = corners ? 'corners' : two ? 'pair' : 'centre';
    if (mode === 'tutorial2') p.spawnPairGap = TUTORIAL2_GAP;
    if (corners) p.spawnCornerInset = TUTORIAL3_INSET;
    if (ram) {
      // one of the seven is a ram, who stands the dog off as readily as Standoff City's do: from anywhere inside his pressure zone
      p.flockKind = 'ram';
      p.flockKindCount = 1;
      p.ramStandDist = 120;
      p.ramStandRelease = 200;
    }
    p.spawnGateClear = 0; // the middle of so small a field is inside the gate's clearance
    p.wandererFrac = 0; // nobody drifts off before the dog is sent
    p.obstacleFreq = 0;
    p.obstacleRandom = false;
    p.bullMax = bulls ? TUTORIAL5_BULLS : 0;
    if (bulls) {
      p.bullChance = 1; // both of them, on every course
      p.bullLayout = 'cross'; // each on a walk of his own across the field and back (sim/flock.ts CROSS_BULLS)
      p.bullSpeed = TUTORIAL5_BULL_PACE;
    }
  }
  if (MODE_TARGET[mode]) p.targetKind = MODE_TARGET[mode];
  const kind = MODE_KIND[mode];
  if (kind) {
    p.sheepCount = KIND_FLOCK;
    p.flockKind = kind;
    const mixed = KIND_MIXED[mode];
    if (mixed) {
      p.sheepCount = mixed.flock;
      p.flockKindCount = mixed.few;
    }
  }
  if (mode === 'standoff') {
    // Standoff City is there to test the stand-off game (owner 2026-11-21): every ram is a loner and stands the dog off readily.
    p.clusterSizeMax = 1; // each ram spawns on his own…
    p.wandererFrac = 1; // …and at rest joins no group
    p.w_coh = 0.25; // worked by the dog they barely pull together
    p.ramStandDist = 120; // a dog coming at him from anywhere inside his pressure zone (R_flee) makes him stand (60 elsewhere), and the game starts
    p.ramStandRelease = 200;
    p.ramStandWait = 1; // ready to stand again sooner after a game
    p.standoffGap = 1;
  }
  if (mode === 'golden') {
    // Gold Rush (owner 2026-11-21): three groups, one large, one medium, one small, and one golden ewe in each.
    [p.spawnGroupLarge, p.spawnGroupMedium, p.spawnGroupSmall] = GOLD_RUSH_GROUPS;
    p.sheepCount = GOLD_RUSH_GROUPS.reduce((a, b) => a + b, 0);
    p.goldenPerGroup = 1;
    p.spawnLayout = 'whole-pasture'; // anywhere in the field: the other layouts huddle the groups together
    p.clusterMinGap = 180; // the three stand well apart, so they read as three (260 on the full field; this one is 0.7 of it each way)
    p.wandererFrac = 0; // nobody drifts off: a group stays a group until the dog works it
  }
  if (mode === 'jerky') {
    p.specials = true;
    p.specialsEachMin = 2;
    p.specialsEachMax = 3;
  }
  if (mode === 'competition') {
    p.course = 'competition';
    p.sheepCount = 8;
  }
  if (sheep !== undefined) p.sheepCount = sheep;
  return p;
}
