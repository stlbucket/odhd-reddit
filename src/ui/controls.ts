import { displayCommand } from '../game/session';
import { litButtons } from './format';

/**
 * The command pads (owner 2026-11-20; arcade 2026-11-25, arcold hidden the same day) and what the controls popup says about every button.
 *   arcade    (the default; once arcade-2, Arcade Too) one Easy and one Lie Down: both follow
 *             the side the dog is on (format.ts `arcadeCommand`); Easy goes on to steady (`arcadePress`); a
 *             Stay There button beside them, and no That'll Do
 *   arcold    (hidden: no host offers it) the three rows of three the game first had, once named arcade: each
 *             button is one fixed command
 *   shepherd  the traditional set (docs/commands-analysis.md): Easy and Lie Down follow the flank the
 *             dog is on, plus steady, stand, get out, get back and look back. Its second row is the
 *             PRESSURE ROW (owner 2026-11-20), which mirrors the dog (`pressureOf`):
 *               0 full pace   easy | stand | lie down
 *               1 easy        steady | stand | lie down, a green-yellow circle badged on steady
 *               2 steady      two circles (green-yellow, yellow-red) where steady was | stand | lie down
 *               3 stopped     three circles (the third red) | stand | lie down
 *             The circles only show the level. Every other command puts him back to full pace.
 * DOM-free: the pad (pad.ts) lays the buttons out from this, the preview (preview.ts) plays each `scene`.
 */
export type PadId = 'arcade' | 'shepherd' | 'arcold';

/** A little scripted run that shows a command: where the dog starts and what he is told, when. */
export interface Scene {
  /**
   * `split`: a small group has been left behind the main flock (look back). `flocklet`: a group of eight stands apart
   * from the main flock (take these). `wall`: sixteen sheep in a flat wall, six more elsewhere (get in).
   */
  flock?: 'split' | 'flocklet' | 'wall';
  /** One sheep of this kind stands at the edge of the flock, on the dog's side (take this, turn, leave it, the nip). */
  special?: 'golden' | 'lamb' | 'black' | 'yearling' | 'ram';
  /** The dog starts at the handler's feet, behind the flock ready to drive, or `near`: close to the special sheep, the flocklet or the wall. */
  dog: 'home' | 'behind' | 'near';
  /** A wolf pack stands outside the fence and the fence guns are drawn (battle stations). */
  wolves?: boolean;
  /**
   * [seconds in, pad command, caption shown (default: the command's own name)]. Besides the pad's commands:
   * `take_this`, `turn`, `leave_it`, `take_these`, `take_those`, `get_in`, `leave_these`, `heel_nip`,
   * `battle_stations`, and `shedding_on` / `shedding_off` (the toggle; a scene with either starts with it off).
   * A step that cannot happen yet (no ring to press, the marker not on the green) waits until it can.
   */
  steps: [number, string, string?][];
  secs: number;
}

export interface Control {
  /** What a press sends (the pad's vocabulary: session.issue). */
  cmd: string;
  /** The button's face. */
  html: string;
  /** Its name in the popup. */
  name: string;
  keys: string;
  /** One line. */
  what: string;
  /** The full description. */
  text: string;
  scene?: Scene;
  /** The grid cell it shares with another control (steady stands where easy was). Default: its own index. */
  cell?: number;
}

export interface Pad {
  id: PadId;
  title: string;
  /** grid-template-areas rows; a control's area is `c<its index>`. */
  areas: string[];
  controls: Control[];
  /** The cell the pressure circles are drawn in (the shepherd pad's easy / steady cell). */
  pressureCell?: number;
  /** The faces of its Easy button by level (format.ts `arcadeLevel`): the arcade pad's goes on to steady and stay there. */
  easyFaces?: string[];
  /** Its buttons fill their areas, however many rows those span (the stylesheet's height is one row). */
  tall?: boolean;
  /** No That'll Do button under the grid, nor in the controls popup (the ⏎ key still recalls him). */
  noRecall?: boolean;
}


const comeBy: Control = {
  cmd: 'come_by', html: 'come <span class="w2">by</span>', name: 'Come by', keys: '←',
  what: 'flank clockwise round the flock',
  text: 'The dog runs clockwise round the flock (C for come by, C for clockwise) and stops by himself behind it.',
  scene: { dog: 'home', steps: [[0.4, 'come_by']], secs: 9 },
};
const away: Control = {
  cmd: 'away', html: 'away', name: 'Away', keys: '→',
  what: 'flank anticlockwise round the flock',
  text: 'The dog runs anticlockwise round the flock (A for away, A for anticlockwise) and stops by himself behind it.',
  scene: { dog: 'home', steps: [[0.4, 'away']], secs: 9 },
};
const walkOn: Control = {
  cmd: 'walk_on', html: 'walk <span class="w2">on</span>', name: 'Walk on', keys: '↑',
  what: 'drive: walk in on the flock from behind',
  text: 'The dog walks straight at the flock from behind and pushes it toward the gate.',
  scene: { dog: 'behind', steps: [[0.4, 'walk_on']], secs: 8 },
};
const thatllDo: Control = {
  cmd: 'that_ll_do', html: 'that\'ll <span class="w2">do</span>', name: 'That\'ll do', keys: '⏎',
  what: 'recall: leave the sheep, back to the handler',
  text: 'The dog leaves the sheep and comes back to the handler.',
  scene: { dog: 'behind', steps: [[0.3, 'walk_on'], [2.5, 'that_ll_do']], secs: 8 },
};
const heelNip: Control = {
  cmd: 'heel_nip', html: 'heel <span class="w2">nip</span>', name: 'Heel nip', keys: 'space',
  what: 'a stubborn ram: press on the green',
  text: 'A stubborn ram faces the dog and will not move. Press with the bar\'s marker on the green and the dog nips his heel: he runs. A miss costs points.',
  scene: { special: 'ram', dog: 'near', steps: [[0.3, 'walk_on'], [0.8, 'heel_nip']], secs: 7 },
};
const takeThis: Control = {
  cmd: 'take_this', html: 'take <span class="w2">this</span>', name: 'Take this', keys: 'space',
  what: 'go in on a special sheep and start her game',
  text: 'Offered when a special sheep is in the gold ring round the dog. He goes in on her and her game starts: see Turn.',
  scene: { special: 'golden', dog: 'near', steps: [[0.1, 'lie_down', ''], [0.5, 'take_this'], [0.6, 'turn']], secs: 9 },
};
const turn: Control = {
  cmd: 'turn', html: 'turn', name: 'Turn', keys: 'space',
  what: 'a special sheep\'s game: press on the green',
  text: 'A marker runs round a ring. Press on the green and she is the dog\'s; on the red she bolts, which costs 50,000.',
  scene: { special: 'black', dog: 'near', steps: [[0.1, 'lie_down', ''], [0.5, 'take_this'], [0.6, 'turn']], secs: 11 },
};
const battle: Control = {
  cmd: 'battle_stations', html: 'battle stations', name: 'Battle stations', keys: 'B',
  what: 'Assault only: man a fence gun',
  text: 'Assault only. The dog runs to the nearest fence gun that bears on a wolf and shoots.',
  scene: { dog: 'behind', wolves: true, steps: [[0.3, 'walk_on'], [1.8, 'battle_stations']], secs: 11 },
};

/** Under the grid on both pads (static buttons in index.html). */
const leaveIt: Control = {
  cmd: 'leave_it', html: 'leave <span class="w2">it</span>', name: 'Leave it', keys: 'space',
  what: 'let go of the sheep he took',
  text: 'The dog lets go of the special sheep he took, and commands work the whole flock again.',
  scene: { special: 'golden', dog: 'near', steps: [[0.1, 'lie_down', ''], [0.5, 'take_this'], [0.6, 'turn'], [7, 'leave_it']], secs: 10 },
};

const shedding: Control = {
  cmd: 'shedding', html: 'shedding', name: 'Shedding', keys: 'toggle',
  what: 'on: take these, take those and get in are offered',
  text: 'Shepherd pad only. A toggle: while it is on, Take These, Take Those and Get In are offered when the dog is placed for them.',
  scene: { flock: 'flocklet', dog: 'near', steps: [[0.1, 'lie_down', ''], [1.4, 'shedding_on'], [3, 'take_these'], [7, 'leave_these'], [8.4, 'shedding_off']], secs: 10 },
};
const takeThese: Control = {
  cmd: 'take_these', html: 'take <span class="w2">these</span>', name: 'Take these', keys: 'space',
  what: 'work one small group and not the flock',
  text: 'With shedding on. A small group standing apart becomes the dog\'s flock, and every command works it alone.',
  scene: { flock: 'flocklet', dog: 'near', steps: [[0.1, 'lie_down', ''], [1.2, 'take_these']], secs: 9 },
};
const getIn: Control = {
  cmd: 'get_in', html: 'get <span class="w2">in</span>', name: 'Get in', keys: 'space',
  what: 'split a wall of sheep in two',
  text: 'With shedding on. The dog cuts through the gap in a wall of sheep and splits it in two, for Take These or Take Those.',
  scene: { flock: 'wall', dog: 'near', steps: [[0.1, 'lie_down', ''], [1.2, 'get_in'], [4, 'take_these']], secs: 10 },
};
const leaveThese: Control = {
  cmd: 'leave_these', html: 'leave <span class="w2">these</span>', name: 'Leave these', keys: 'space',
  what: 'let go of the group he took',
  text: 'The dog lets go of the group he took, and commands work the whole flock again.',
  scene: { flock: 'flocklet', dog: 'near', steps: [[0.1, 'lie_down', ''], [1.2, 'take_these'], [5.5, 'leave_these']], secs: 9 },
};

export const COMMON: Control[] = [thatllDo, heelNip, takeThis, turn, leaveIt, shedding, takeThese, getIn, leaveThese, battle];

const ARCOLD: Pad = {
  id: 'arcold',
  title: 'Arcold',
  areas: ['c0 c1 c2', 'c3 c4 c5', 'c6 c7 c8'],
  controls: [
    comeBy,
    walkOn,
    away,
    {
      cmd: 'come_by_easy', html: 'come <span class="w2">easy</span>', name: 'Come easy', keys: '⇧←',
      what: 'a gentle clockwise flank',
      text: 'The clockwise flank at a walk. Slower, and the sheep hardly notice him.',
      scene: { dog: 'home', steps: [[0.4, 'come_by_easy']], secs: 11 },
    },
    {
      cmd: 'easy', html: 'easy', name: 'Easy', keys: '⇧↑',
      what: 'the slow drive',
      text: 'Walk on at about half pace: a slow, calm drive.',
      scene: { dog: 'behind', steps: [[0.3, 'walk_on'], [3, 'easy']], secs: 9 },
    },
    {
      cmd: 'away_easy', html: 'away <span class="w2">easy</span>', name: 'Away easy', keys: '⇧→',
      what: 'a gentle anticlockwise flank',
      text: 'The anticlockwise flank at a walk. Slower, and the sheep hardly notice him.',
      scene: { dog: 'home', steps: [[0.4, 'away_easy']], secs: 11 },
    },
    {
      cmd: 'lie_down_left', html: 'left <span class="w2">down</span>', name: 'Left down', keys: '⌥←',
      what: 'stop, eye turned to his left',
      text: 'The dog drops with his eye turned left, and blocks that side.',
      scene: { dog: 'behind', steps: [[0.3, 'walk_on'], [3, 'lie_down_left']], secs: 7 },
    },
    {
      cmd: 'lie_down', html: 'lie <span class="w2">down</span>', name: 'Lie down', keys: '↓',
      what: 'stop and drop',
      text: 'The stop. The dog drops where he is and the sheep settle.',
      scene: { dog: 'behind', steps: [[0.3, 'walk_on'], [3, 'lie_down']], secs: 7 },
    },
    {
      cmd: 'lie_down_right', html: 'right <span class="w2">down</span>', name: 'Right down', keys: '⌥→',
      what: 'stop, eye turned to his right',
      text: 'The dog drops with his eye turned right, and blocks that side.',
      scene: { dog: 'behind', steps: [[0.3, 'walk_on'], [3, 'lie_down_right']], secs: 7 },
    },
  ],
};

const ARCADE: Pad = {
  id: 'arcade',
  title: 'Arcade',
  // (owner 2026-11-25) the top three two rows high; easy and lie down two thirds wide under them; stay there to
  // their right, two rows high; no that'll do. With the pad on the left the low rows are mirrored (game.css)
  areas: ['c0 c1 c2', 'c0 c1 c2', 'c3 c3 c5', 'c4 c4 c5'],
  tall: true,
  noRecall: true,
  easyFaces: ['easy', 'steady', 'steady'],
  controls: [
    comeBy,
    walkOn,
    away,
    {
      cmd: 'easy', html: 'easy', name: 'Easy, steady', keys: '⇧↑',
      what: 'one button: slower, then slower still',
      text: 'Slows whatever he is doing to two thirds pace. The button then reads steady: press again for one third.',
      scene: { dog: 'home', steps: [[0.4, 'come_by'], [2.2, 'come_by_pace_1', 'EASY'], [5.2, 'come_by_pace_2', 'STEADY']], secs: 12 },
    },
    {
      cmd: 'lie_down', html: 'lie <span class="w2">down</span>', name: 'Lie down', keys: '↓',
      what: 'stop and drop; off a flank, turned to that side',
      text: 'The stop. The dog drops where he is; off a flank he drops facing the side he was heading for, and blocks it.',
      scene: { dog: 'home', steps: [[0.4, 'away'], [3.2, 'lie_down_right', 'LIE DOWN']], secs: 8 },
    },
    {
      cmd: 'stay_there', html: 'stay <span class="w2">there</span>', name: 'Stay there', keys: '',
      what: 'stop on his feet',
      text: 'The dog stops on his feet and stops pushing, so the sheep settle.',
      scene: { dog: 'behind', steps: [[0.3, 'walk_on'], [2.5, 'stay_there']], secs: 7 },
    },
  ],
};

const SHEPHERD: Pad = {
  id: 'shepherd',
  title: 'Shepherd',
  areas: ['c0 c1 c2', 'c3 c5 c6', 'c7 c8 c9'], // c4 is steady, which stands in easy's cell (c3)
  pressureCell: 3,
  controls: [
    comeBy,
    walkOn,
    away,
    {
      cmd: 'easy', html: 'easy', name: 'Easy', keys: '⇧↑',
      what: 'slower: a gentle flank or the slow drive',
      text: 'Slows whatever he is doing: a flank goes to a walk, a drive to half pace. The button then offers steady.',
      scene: { dog: 'home', steps: [[0.4, 'come_by'], [2.2, 'come_by_easy', 'EASY']], secs: 11 },
    },
    {
      cmd: 'steady', html: 'steady', name: 'Steady', keys: '⇧↑',
      what: 'slower still and further off (offered once he is on easy)',
      text: 'Slower still, and he gives the sheep more room. Offered once he is on easy.',
      scene: { dog: 'home', steps: [[0.4, 'come_by'], [2.2, 'come_by_easy', 'EASY'], [4.6, 'steady']], secs: 13 }, // the Easy animation, taken one step further
      cell: 3,
    },
    {
      cmd: 'stand', html: 'stand', name: 'Stand', keys: '⇧↓',
      what: 'stop on his feet and lean on them',
      text: 'The dog stops on his feet and stares. The sheep in front of him ease away without him taking a step.',
      scene: { dog: 'behind', steps: [[0.3, 'walk_on'], [2.5, 'stand']], secs: 9 },
    },
    {
      cmd: 'lie_down', html: 'lie <span class="w2">down</span>', name: 'Lie down', keys: '↓',
      what: 'stop and drop; off a flank, turned to that side',
      text: 'The stop. The dog drops where he is; off a flank he drops facing the side he was heading for, and blocks it.',
      scene: { dog: 'home', steps: [[0.4, 'away'], [3.2, 'lie_down_right', 'LIE DOWN']], secs: 8 },
    },
    {
      cmd: 'get_out', html: 'get <span class="w2">out</span>', name: 'Get out', keys: 'J',
      what: 'swing the flank out wide',
      text: 'On a flank only. The dog swings out wide and gets behind the sheep without disturbing them.',
      scene: { dog: 'home', steps: [[0.4, 'come_by'], [1.6, 'get_out']], secs: 12 },
    },
    {
      cmd: 'get_back', html: 'get <span class="w2">back</span>', name: 'Get back', keys: 'K',
      what: 'back off the sheep, same job',
      text: 'The dog backs off the sheep, then carries on from further away. Use it when he is too close at a gate.',
      scene: { dog: 'behind', steps: [[0.3, 'walk_on'], [3.5, 'get_back']], secs: 9 },
    },
    {
      cmd: 'look_back', html: 'look <span class="w2">back</span>', name: 'Look back', keys: 'L',
      what: 'go for the sheep left behind',
      text: 'When the flock has split, the dog goes for the biggest group left behind. Press again to send him back.',
      scene: { flock: 'split', dog: 'behind', steps: [[0.3, 'walk_on'], [2.2, 'look_back'], [3.4, 'come_by']], secs: 14 },
    },
  ],
};

export const PADS: Record<PadId, Pad> = { arcade: ARCADE, shepherd: SHEPHERD, arcold: ARCOLD };
/** The pads a player is offered where the host does not say (host.ts `padsOffered`): arcold is hidden (owner 2026-11-25). */
export const SHOWN_PADS: readonly PadId[] = ['arcade', 'shepherd'];
export const isPad = (v: unknown): v is PadId => v === 'arcade' || v === 'shepherd' || v === 'arcold';

interface DogLike {
  command: string;
  flankEasy?: boolean;
  lieSide?: number;
  flankWide?: boolean;
  steady?: boolean;
  work?: unknown;
  back?: unknown;
  bark?: unknown;
  shove?: unknown;
}

/** The `data-cmd` buttons lit for the dog's state on a pad. */
export function litFor(pad: PadId, dog: DogLike, battle = false): string[] {
  // a bark or a shove rides on the live command: the command itself stays lit
  const shown = displayCommand({ command: dog.command, flankEasy: dog.flankEasy, lieSide: dog.lieSide }, battle);
  if (pad === 'arcold' || battle) return [shown];
  let lit = litButtons(shown);
  if (pad === 'arcade') return lit; // the flank and the long button under it, and none of the shepherd pad's verbs
  if (dog.steady) lit = lit.filter((c) => c !== 'easy').concat('steady');
  else if (dog.flankWide) lit.push('get_out');
  if (dog.work) lit.push('look_back');
  if (dog.back) lit.push('get_back');
  if (dog.bark) lit.push('bark');
  if (dog.shove) lit.push('shove');
  return lit;
}

/**
 * The pressure row's level for the dog's state: 0 full pace (or at heel), 1 easy (a gentle flank or the
 * slow drive, his own easing included), 2 steady, 3 stopped (lie down, stand, stay there).
 */
export function pressureOf(dog: DogLike, battle = false): 0 | 1 | 2 | 3 {
  if (battle) return 0;
  if (dog.command === 'lie_down' || dog.command === 'stand' || dog.command === 'stay_there') return 3;
  if (dog.steady) return 2;
  if (dog.command === 'easy' || (dog.flankEasy && (dog.command === 'come_by' || dog.command === 'away'))) return 1;
  return 0;
}

/**
 * What a command KEY sends on either pad (owner 2026-11-20): ⇧↑ is easy, and once he is on easy (a gentle
 * flank or the slow drive) or already steady it is steady, as the shepherd pad's button turns into steady.
 */
export function keyCommand(cmd: string, dog: DogLike, battle = false): string {
  const level = pressureOf(dog, battle);
  return cmd === 'easy' && (level === 1 || level === 2) ? 'steady' : cmd;
}

/** The special buttons beside the pad (pad.ts `showSpecials`). */
export const SPECIAL_IDS = ['turn', 'nip', 'pause', 'takeThis', 'takeThese', 'takeThose', 'getIn', 'leaveIt', 'leaveThese'] as const;
export type SpecialId = (typeof SPECIAL_IDS)[number];

interface OfferSim {
  standoff: { phase: string } | null;
  goldTurn: { phase: string } | null;
  dog: { take: number; these: boolean };
  takeThisTarget(): number;
  takeTheseTargets(): number[][];
  getInTarget(): { cut: { x: number; y: number } } | null;
}

/**
 * Which special buttons are on offer for the sim's state, nearest the pad first (the big pause button is the page's
 * own). A game's own press (turn, the bar's nip) has the place to itself. `groups`: take these, take those and get in
 * can be offered (the shepherd pad with shedding on). `flk` and `cut` are what those buttons mean: the flocklets
 * and the weak spot. `single`: take this can be offered (the shepherd pad, or a game of one special kind: owner
 * 2026-11-23; without it turn and leave it never come up either). One rule for the page (app.ts) and the popup's animations (preview.ts).
 */
export function specialsOffered(flock: object, groups: boolean, single = true): { up: SpecialId[]; flk: number[][]; cut: { cut: { x: number; y: number } } | null } {
  const sim = flock as OfferSim; // (the FlockSim: its fields are untyped)
  const so = sim.standoff, gt = sim.goldTurn, dog = sim.dog;
  const on = groups && !so && !gt;
  const flk = on ? sim.takeTheseTargets() : [];
  const cut = on ? sim.getInTarget() : null;
  const up: SpecialId[] = [];
  if (gt && gt.phase === 'ring') up.push('turn'); // the ring of a golden ewe, lamb, black sheep or yearling is live
  else if (so) { if (so.phase === 'bar') up.push('nip'); } // the nip is the ram's stand-off game's press and nothing else (owner 2026-11-21)
  else {
    if (single && sim.takeThisTarget() >= 0) up.push('takeThis'); // a golden ewe, lamb, black sheep or yearling inside his Take This ring
    if (flk[0]) up.push('takeThese'); // a flocklet inside his Take This ring
    if (flk[1]) up.push('takeThose'); // …and a second one (then there is no Take This: sim takeThisTarget)
    const leave: SpecialId | null = dog.take >= 0 ? 'leaveIt' : dog.these ? 'leaveThese' : null; // he has a golden ewe taken, or a flocklet
    // never more than two (owner 2026-11-21): Get In, on a group flat enough to split, gives way while two others are up
    if (cut && up.length + (leave ? 1 : 0) < 2) up.push('getIn');
    if (leave) up.push(leave);
  }
  return { up, flk, cut };
}

/** What the pad flashes when the sim refuses a command (nothing changed). */
export const REFUSED: Record<string, string> = { look_back: 'NOBODY BEHIND', get_out: 'NOT FLANKING', steady: 'NOT WORKING', get_back: 'AT HEEL' };
