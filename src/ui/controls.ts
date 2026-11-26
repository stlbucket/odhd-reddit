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
  /** The set's description on its card in the popup, on every screen size: keep it to a few lines on a phone. */
  blurb: string;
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

const FLANK_END = ' He stops by himself once he is behind the flock, in line with the gate, and eases into a slow drive.';

const comeBy: Control = {
  cmd: 'come_by', html: 'come <span class="w2">by</span>', name: 'Come by', keys: '←',
  what: 'flank clockwise round the flock',
  text: 'The dog runs clockwise round the outside of the flock (C for come by, C for clockwise), slipping between the sheep and a fence when one is close.' + FLANK_END,
  scene: { dog: 'home', steps: [[0.4, 'come_by']], secs: 9 },
};
const away: Control = {
  cmd: 'away', html: 'away', name: 'Away', keys: '→',
  what: 'flank anticlockwise round the flock',
  text: 'The dog runs anticlockwise round the outside of the flock (A for away, A for anticlockwise). Otherwise the same as come by.' + FLANK_END,
  scene: { dog: 'home', steps: [[0.4, 'away']], secs: 9 },
};
const walkOn: Control = {
  cmd: 'walk_on', html: 'walk <span class="w2">on</span>', name: 'Walk on', keys: '↑',
  what: 'drive: walk in on the flock from behind',
  text: 'The dog walks straight at the flock from the side away from the gate and pushes it along at the sheep\'s own pace. He keeps a gap, and if the flock stalls in front of him he drops to easy by himself. Traditionally also "walk up".',
  scene: { dog: 'behind', steps: [[0.4, 'walk_on']], secs: 8 },
};
const thatllDo: Control = {
  cmd: 'that_ll_do', html: 'that\'ll <span class="w2">do</span>', name: 'That\'ll do', keys: '⏎',
  what: 'recall: leave the sheep, back to the handler',
  text: 'The dog leaves the sheep and comes straight back to the handler by the gate. The flock relaxes as he goes. Use it to start again from a clean position.',
  scene: { dog: 'behind', steps: [[0.3, 'walk_on'], [2.5, 'that_ll_do']], secs: 8 },
};
const heelNip: Control = {
  cmd: 'heel_nip', html: 'heel <span class="w2">nip</span>', name: 'Heel nip', keys: 'space',
  what: 'a stubborn ram: press on the green',
  text: 'Only in a ram\'s stand-off. A stubborn ram turns to face the dog and will not move; the camera closes in and a bar sweeps from feint to nip and back, with the button flashing orange beside the pad. Press on the green and the dog nips his heel: the ram runs off, and that pays 5,000. In the red band it is a near miss (it costs 10,000) and the bar starts again. Anywhere else, or no press for eight seconds, is a feint (it costs 1,000) and the ram trots off slowly. Wait too long with the dog right in and the ram stamps by himself. Afterwards that ram is half as bold.',
  scene: { special: 'ram', dog: 'near', steps: [[0.3, 'walk_on'], [0.8, 'heel_nip']], secs: 7 },
};
const takeThis: Control = {
  cmd: 'take_this', html: 'take <span class="w2">this</span>', name: 'Take this', keys: 'space',
  what: 'go in on a special sheep and start her game',
  text: 'Offered while a golden ewe, a lamb, a black sheep or a yearling is inside the gold ring round the dog. She turns to face him, he goes straight in on her, and her game starts: see Turn. Any other command calls it off, and so do six seconds without reaching her. The button flashes in her colour where the nip button shows. With two small groups in reach it is not offered: take a group first (Take These).',
  scene: { special: 'golden', dog: 'near', steps: [[0.1, 'lie_down', ''], [0.5, 'take_this'], [0.6, 'turn']], secs: 9 },
};
const turn: Control = {
  cmd: 'turn', html: 'turn', name: 'Turn', keys: 'space',
  what: 'a special sheep\'s game: press on the green',
  text: 'Only in the game Take This starts. The camera goes over the top of her and a marker runs round a ring: about a seventh of it is green, the rest red, and the marker goes faster the more worked up she is, so settle her before you go in. Press on the green and she walks away from her group, the dog\'s now: see Leave it. On the red, or with no press for eight seconds, she bolts through her group, which costs 50,000. A golden ewe has one ring to hit and pays 10,000; a lamb two (50,000), a black sheep three (100,000), a yearling four (200,000). After each hit the green moves and the marker turns back the other way.',
  scene: { special: 'black', dog: 'near', steps: [[0.1, 'lie_down', ''], [0.5, 'take_this'], [0.6, 'turn']], secs: 11 },
};
const battle: Control = {
  cmd: 'battle_stations', html: 'battle stations', name: 'Battle stations', keys: 'B',
  what: 'Assault only: man a fence gun',
  text: 'Assault only. The dog runs to the nearest fence gun that bears on a wolf, rears up and shoots. Any other command stands him down.',
  scene: { dog: 'behind', wolves: true, steps: [[0.3, 'walk_on'], [1.8, 'battle_stations']], secs: 11 },
};

/** Under the grid on both pads (static buttons in index.html). */
const leaveIt: Control = {
  cmd: 'leave_it', html: 'leave <span class="w2">it</span>', name: 'Leave it', keys: 'space',
  what: 'let go of the sheep he took',
  text: 'Once Take This and Turn have given the dog a special sheep, every command works that one sheep and not the flock, for as long as she stays inside his pressure radius. If she gets outside it she heads back to a flock and has to be taken again. Leave It gives the dog the whole flock back. The button sits where the nip button shows for as long as he has her.',
  scene: { special: 'golden', dog: 'near', steps: [[0.1, 'lie_down', ''], [0.5, 'take_this'], [0.6, 'turn'], [7, 'leave_it']], secs: 10 },
};

const shedding: Control = {
  cmd: 'shedding', html: 'shedding', name: 'Shedding', keys: 'toggle',
  what: 'on: take these, take those and get in are offered',
  text: 'Shepherd pad only. Shedding is splitting sheep off the flock. A toggle beside That\'ll Do, green while it is on: Take These, Take Those and Get In then come up beside the pad when the dog is placed for them, with the outlines of the groups they mean. Off, none of them is offered. A group already taken stays taken until Leave These. It is off at the start of a visit, and there is none on the assault.',
  scene: { flock: 'flocklet', dog: 'near', steps: [[0.1, 'lie_down', ''], [1.4, 'shedding_on'], [3, 'take_these'], [7, 'leave_these'], [8.4, 'shedding_off']], secs: 10 },
};
const takeThese: Control = {
  cmd: 'take_these', html: 'take <span class="w2">these</span>', name: 'Take these', keys: 'space',
  what: 'work one small group and not the flock',
  text: 'Shepherd pad only, with shedding on. Offered while a small group standing apart from the main flock (seven to thirty sheep) is inside the gold ring round the dog; a line runs from the button to the group. With two such groups in reach there are two buttons, Take These for the nearer and Take Those for the other, and no Take This. Take These makes that group his flock: he eases it away from the others and every command works it alone. A bigger group has to be split first (Get In). Leave These gives him the whole flock back.',
  scene: { flock: 'flocklet', dog: 'near', steps: [[0.1, 'lie_down', ''], [1.2, 'take_these']], secs: 9 },
};
const getIn: Control = {
  cmd: 'get_in', html: 'get <span class="w2">in</span>', name: 'Get in', keys: 'space',
  what: 'split a wall of sheep in two',
  text: 'Shepherd pad only, with shedding on. Offered when the dog\'s pressure has flattened a group of more than fifteen sheep into a wall, about one and a half times as long as it is deep; a line runs from the button to the widest gap. The dog goes flat out through that gap and drops, and the two sides walk apart. Take These and Take Those are then offered on them and the field holds still for two seconds while you choose. Take neither and after six seconds the two sides are one group again. Any command before he reaches the gap calls it off. The whole herd in one group is never split.',
  scene: { flock: 'wall', dog: 'near', steps: [[0.1, 'lie_down', ''], [1.2, 'get_in'], [4, 'take_these']], secs: 10 },
};
const leaveThese: Control = {
  cmd: 'leave_these', html: 'leave <span class="w2">these</span>', name: 'Leave these', keys: 'space',
  what: 'let go of the group he took',
  text: 'Only after Take These. The dog lets go of the group and every command works the whole flock again.',
  scene: { flock: 'flocklet', dog: 'near', steps: [[0.1, 'lie_down', ''], [1.2, 'take_these'], [5.5, 'leave_these']], secs: 9 },
};

export const COMMON: Control[] = [thatllDo, heelNip, takeThis, turn, leaveIt, shedding, takeThese, getIn, leaveThese, battle];

const ARCOLD: Pad = {
  id: 'arcold',
  title: 'Arcold',
  blurb: 'Nine buttons, one fixed command each.',
  areas: ['c0 c1 c2', 'c3 c4 c5', 'c6 c7 c8'],
  controls: [
    comeBy,
    walkOn,
    away,
    {
      cmd: 'come_by_easy', html: 'come <span class="w2">easy</span>', name: 'Come easy', keys: '⇧←',
      what: 'a gentle clockwise flank',
      text: 'The same clockwise flank as come by, at a walk instead of a run. It takes longer to get round but the sheep hardly notice him, so use it close to a nervous flock or near the gate out.',
      scene: { dog: 'home', steps: [[0.4, 'come_by_easy']], secs: 11 },
    },
    {
      cmd: 'easy', html: 'easy', name: 'Easy', keys: '⇧↑',
      what: 'the slow drive',
      text: 'Walk on at about half pace. The dog still pushes the flock toward the gate out, but slowly, which keeps stress down and stops a rush at the gate.',
      scene: { dog: 'behind', steps: [[0.3, 'walk_on'], [3, 'easy']], secs: 9 },
    },
    {
      cmd: 'away_easy', html: 'away <span class="w2">easy</span>', name: 'Away easy', keys: '⇧→',
      what: 'a gentle anticlockwise flank',
      text: 'The same anticlockwise flank as away, at a walk instead of a run. Slow, quiet and safe close to the sheep.',
      scene: { dog: 'home', steps: [[0.4, 'away_easy']], secs: 11 },
    },
    {
      cmd: 'lie_down_left', html: 'left <span class="w2">down</span>', name: 'Left down', keys: '⌥←',
      what: 'stop, eye turned to his left',
      text: 'The dog drops where he is with his eye turned to his left. He stops pushing, and the wall his stare makes covers that side: use it to shut the door on sheep trying to slip past on his left.',
      scene: { dog: 'behind', steps: [[0.3, 'walk_on'], [3, 'lie_down_left']], secs: 7 },
    },
    {
      cmd: 'lie_down', html: 'lie <span class="w2">down</span>', name: 'Lie down', keys: '↓',
      what: 'stop and drop',
      text: 'The dog drops where he is. The pressure comes off and the sheep settle, but his stare still blocks the ones straight in front of him. The basic stop: use it whenever things are going too fast.',
      scene: { dog: 'behind', steps: [[0.3, 'walk_on'], [3, 'lie_down']], secs: 7 },
    },
    {
      cmd: 'lie_down_right', html: 'right <span class="w2">down</span>', name: 'Right down', keys: '⌥→',
      what: 'stop, eye turned to his right',
      text: 'The dog drops where he is with his eye turned to his right, shutting the door on that side.',
      scene: { dog: 'behind', steps: [[0.3, 'walk_on'], [3, 'lie_down_right']], secs: 7 },
    },
  ],
};

const ARCADE: Pad = {
  id: 'arcade',
  title: 'Arcade',
  blurb: 'One lie down, one easy that goes on to steady, and stay there. The simple one to start on.',
  // (owner 2026-11-25) the top three two rows high; easy and lie down two thirds wide under them; stay there to
  // their right, two rows high; no that'll do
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
      text: 'One button that slows him a step at a time. Easy is two thirds of full pace: on a flank he keeps flanking the same way, lying down turned to one side he gets up into that side\'s flank, otherwise it is the drive. The button then reads steady: press it for one third of full pace. Any other command puts it back to easy.',
      scene: { dog: 'home', steps: [[0.4, 'come_by'], [2.2, 'come_by_pace_1', 'EASY'], [5.2, 'come_by_pace_2', 'STEADY']], secs: 12 },
    },
    {
      cmd: 'lie_down', html: 'lie <span class="w2">down</span>', name: 'Lie down', keys: '↓',
      what: 'stop and drop; off a flank, turned to that side',
      text: 'The stop. The dog drops where he is and the pressure comes off. Off a come by he drops with his eye turned left, off an away turned right, so he blocks the side he was heading for; otherwise he looks straight ahead. Given again while he is down, he keeps the side he has.',
      scene: { dog: 'home', steps: [[0.4, 'away'], [3.2, 'lie_down_right', 'LIE DOWN']], secs: 8 },
    },
    {
      cmd: 'stay_there', html: 'stay <span class="w2">there</span>', name: 'Stay there', keys: '',
      what: 'stop on his feet',
      text: 'The dog stops where he is and stays on his feet. He stops pushing, so the sheep settle. Easy gets him going again at two thirds of full pace; a flank or walk on at full pace.',
      scene: { dog: 'behind', steps: [[0.3, 'walk_on'], [2.5, 'stay_there']], secs: 7 },
    },
  ],
};

const SHEPHERD: Pad = {
  id: 'shepherd',
  title: 'Shepherd',
  blurb: 'The traditional commands. Easy and lie down follow the flank he is on.',
  areas: ['c0 c1 c2', 'c3 c5 c6', 'c7 c8 c9'], // c4 is steady, which stands in easy's cell (c3)
  pressureCell: 3,
  controls: [
    comeBy,
    walkOn,
    away,
    {
      cmd: 'easy', html: 'easy', name: 'Easy', keys: '⇧↑',
      what: 'slower: a gentle flank or the slow drive',
      text: 'Slows whatever he is doing. On a come by or an away he keeps flanking the same way, at a walk (the flank\'s button stays lit). Otherwise it is the slow drive: walk on at about half pace. While he is on easy the button gives way to steady, with a green and yellow circle on its corner; walk on, a flank or any other command puts him back to full pace.',
      scene: { dog: 'home', steps: [[0.4, 'come_by'], [2.2, 'come_by_easy', 'EASY']], secs: 11 },
    },
    {
      cmd: 'steady', html: 'steady', name: 'Steady', keys: '⇧↑',
      what: 'slower still and further off (offered once he is on easy)',
      text: 'Traditionally also "take time". It takes the place of the Easy button while he is on easy. A little slower than easy, and he gives the sheep more room as well: a flank turns gentle and swings out wide, a drive drops to easy and he falls back a little and holds that gap for a few seconds. The button then gives way to two circles, and stand and lie down add a third, red one.',
      scene: { dog: 'home', steps: [[0.4, 'come_by'], [2.2, 'come_by_easy', 'EASY'], [4.6, 'steady']], secs: 13 }, // the Easy animation, taken one step further
      cell: 3,
    },
    {
      cmd: 'stand', html: 'stand', name: 'Stand', keys: '⇧↓',
      what: 'stop on his feet and lean on them',
      text: 'The dog stops on his feet and holds his spot with a longer stare. The sheep in front of him ease away slowly without him taking a step: the calm way to move them the last few yards out through the gate. (This was called lean.) While he is stopped the second row shows three circles, the last one red.',
      scene: { dog: 'behind', steps: [[0.3, 'walk_on'], [2.5, 'stand']], secs: 9 },
    },
    {
      cmd: 'lie_down', html: 'lie <span class="w2">down</span>', name: 'Lie down', keys: '↓',
      what: 'stop and drop; off a flank, turned to that side',
      text: 'The stop. The dog drops where he is and the pressure comes off. Given on a come by he drops with his eye turned left, on an away turned right (that flank\'s button stays lit with it), so he blocks the side he was heading for. Given again while he is down, he keeps the side he has. While he is stopped the second row shows three circles, the last one red.',
      scene: { dog: 'home', steps: [[0.4, 'away'], [3.2, 'lie_down_right', 'LIE DOWN']], secs: 8 },
    },
    {
      cmd: 'get_out', html: 'get <span class="w2">out</span>', name: 'Get out', keys: 'J',
      what: 'swing the flank out wide',
      text: 'Traditionally also "out". Only on a come by or an away: the dog swings out and finishes the flank on a much bigger ring, just outside the distance at which the sheep react to him. He gets behind them without disturbing them, at full pace: a gentle flank stops being gentle. The next flank you give is a normal one again.',
      scene: { dog: 'home', steps: [[0.4, 'come_by'], [1.6, 'get_out']], secs: 12 },
    },
    {
      cmd: 'get_back', html: 'get <span class="w2">back</span>', name: 'Get back', keys: 'K',
      what: 'back off the sheep, same job',
      text: 'Traditionally also "go back". The dog backs straight off the sheep for a moment, still facing them, then carries on with what he was doing from further away, at full pace (an easy drive is a walk on again). On a drive he keeps the bigger gap for a few seconds before creeping in again. Use it when he is too close at a gate.',
      scene: { dog: 'behind', steps: [[0.3, 'walk_on'], [3.5, 'get_back']], secs: 9 },
    },
    {
      cmd: 'look_back', html: 'look <span class="w2">back</span>', name: 'Look back', keys: 'L',
      what: 'go for the sheep left behind',
      text: 'When the flock has split, the dog leaves the group he has and takes the biggest group left behind as his flock: every flank and drive you give is now worked round them (their outline is the one drawn). It ends by itself when they rejoin the others, or press it again to send him back to the whole flock. Either way he is back at full pace. Nothing happens if nobody is left behind.',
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
