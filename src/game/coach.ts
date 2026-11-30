import type { Mode } from './modes';
import type { RunInput } from './runlog';
import type { CommandOpts } from './session';
import { AUTO_DEFAULTS, type FlockSim } from './sim';

/**
 * What a recorded game says about each of its commands when it is watched as a demo or a tutorial (playback.ts
 * `stops`, src/ui/replay.ts): the command's name, what it means to a shepherd, and why it is given now.
 *
 * A recording holds only the inputs, not the handler's reasons, so the reason is read off the game as it stands just
 * before the command lands: where the dog is against the line through the flock to the next gate or the pen, how
 * strung out the flock is, who is panicking, how near the pen is. They are the readings the demo handler decides by
 * (sim/auto.ts), with its thresholds, so its own games are explained as it would explain them, and a person's game is
 * explained by the same rules. It reads the sim and changes nothing. No DOM: it runs in Node.
 */
export interface Lesson {
  /** The command as the shepherd calls it. */
  name: string;
  /** What it means in herding terms. */
  means: string;
  /** Why it is given now. In plain words: no angles or distances in numbers. */
  why: string;
  /** The command's key on a keyboard ("←", "⇧↑", "space"); the popup's header shows it, off phones. */
  keys: string;
}

/**
 * A stop that is not at a command (playback.ts `moment`): a ram's or a bellwether's confrontation with the dog is
 * about to play (`confront`, in a demo and in a tutorial), or a bull is turning a sheep aside for the first time
 * (`bull`, in a demo: `sheep` is that sheep, `of` is `bull`). `sheep`: its index in the sim; `of`: its kind (`ram`,
 * `bell`). These are the only places a special sheep is spoken of (owner 2026-11-26). And `strike` (owner 2026-11-29,
 * a tutorial on a tutorials' board only): the dog has just cost the run a strike; `sheep` is -1 and `of` is `strike`.
 */
export interface Moment {
  kind: 'confront' | 'bull' | 'strike';
  sheep: number;
  of: string;
}

/** What the reasons are read from (`readField`). */
export interface Reading {
  /** Sheep still to be worked. */
  working: number;
  /** "gate 2" or "the pen": what the flock is being taken to. */
  what: string;
  /** The dog's angle off the spot behind the flock, in degrees: + is clockwise of it. */
  off: number;
  /** The furthest sheep from the flock's centre, over the radius of a tidy bunch that size. */
  spread: number;
  panics: number;
  /** Mean stress, 0 to 1. */
  stress: number;
  /** From the flock's centre to the pen's mouth; Infinity while a gate is still to be taken. */
  penDist: number;
  /** From the flock's centre to what it is being taken to. */
  objDist: number;
  /** What the dog was on. */
  command: string;
  finished: boolean;
}

const RAD = Math.PI / 180;

export function readField(sim: FlockSim): Reading {
  const o = AUTO_DEFAULTS;
  const sheep = sim.sheep as { pos: { x: number; y: number }; through?: unknown; down?: unknown; panic?: unknown; stress?: number }[];
  const act = sheep.filter((s) => !s.through && !s.down);
  const g = sim.computeGCM() as { x: number; y: number };
  const gate = (sim.nextGate ? sim.nextGate() : null) as { x: number; y: number; order: number } | null;
  const aim = (sim.aim ? sim.aim() : sim.p.goal) as { x: number; y: number };
  const pen = sim.gate as { x: number; y: number };
  const dog = sim.dog as { pos: { x: number; y: number }; command: string };
  const behind = Math.atan2(g.y - aim.y, g.x - aim.x);
  let off = (Math.atan2(dog.pos.y - g.y, dog.pos.x - g.x) - behind) % (Math.PI * 2);
  if (off > Math.PI) off -= Math.PI * 2;
  if (off < -Math.PI) off += Math.PI * 2;
  let far = 0;
  let panics = 0;
  let stress = 0;
  for (const s of act) {
    far = Math.max(far, Math.hypot(s.pos.x - g.x, s.pos.y - g.y));
    if (s.panic) panics++;
    stress += s.stress ?? 0;
  }
  const tight = Math.max(o.tightMin, o.tightK * (sim.p.r_sep as number) * Math.sqrt(Math.max(1, act.length)));
  const penDist = gate ? Infinity : Math.hypot(g.x - pen.x, g.y - pen.y);
  return {
    working: act.length,
    what: gate ? `gate ${gate.order}` : 'the gate out',
    off: off / RAD,
    spread: far / tight,
    panics,
    stress: act.length ? stress / act.length : 0,
    penDist,
    objDist: gate ? Math.hypot(g.x - gate.x, g.y - gate.y) : penDist,
    command: dog.command,
    finished: !!sim.run.finished,
  };
}

const FLANK_MEANS = (way: string) => `The dog circles the flock ${way}. It moves the dog, not the sheep.`;

/** The key of each press (`pressesFor`'s first name), as the controls popup gives them (src/ui/controls.ts). */
const KEYS: Record<string, string> = {
  come_by: '←', away: '→', walk_on: '↑', lie_down: '↓', that_ll_do: '⏎', easy: '⇧↑', steady: '⇧↑', stand: '⇧↓',
  come_by_easy: '⇧←', away_easy: '⇧→', lie_down_left: '⌥←', lie_down_right: '⌥→',
  get_out: 'J', get_back: 'K', look_back: 'L', battle_stations: 'B',
  nip: 'space', takeThis: 'space', turn: 'space', leaveIt: 'space', takeThese: 'space', takeThose: 'space', getIn: 'space', leaveThese: 'space',
};

/** What each command means to a shepherd, by the sim's verb or the special button's name. */
const MEANS: Record<string, string> = {
  come_by: FLANK_MEANS('clockwise'),
  away: FLANK_MEANS('anticlockwise'),
  walk_on: 'The dog walks straight at the sheep. They move directly away from him.',
  easy: 'Half pace. Less pressure, so the sheep walk.',
  steady: 'Slower still, and further off.',
  lie_down: 'The dog drops and his pressure comes off. His stare still holds the sheep in front of him.',
  stand: 'He stops on his feet and holds the sheep with his eye.',
  stay_there: 'He stops where he is.',
  that_ll_do: 'The dog leaves the sheep and comes back to you.',
  get_out: 'The dog swings wider, out where the sheep ignore him.',
  get_back: 'The dog backs off and keeps working from further away.',
  look_back: 'The dog goes back for sheep left behind.',
  bark: 'A burst of pressure for sheep that will not move.',
  shove: 'A short hard push at sheep standing their ground.',
  battle_stations: 'The dog runs to a fence gun and shoots at the wolves.',
  nip: 'A ram that faces the dog will not move for him: a nip at his heel moves him. Too early and he stamps or trots off, and you lose points.',
  takeThis: 'The dog goes in on one sheep to split her off.',
  turn: 'The dog turns her away from her group.',
  leaveIt: 'The dog drops the single sheep and works the whole flock.',
  takeThese: 'The small group standing apart becomes the dog\'s flock.',
  takeThose: 'The further of two small groups becomes the dog\'s flock.',
  getIn: 'The dog runs through a gap in a line of sheep and splits it.',
  leaveThese: 'The dog drops his group and works the whole flock.',
};

const NAMES: Record<string, string> = {
  come_by: 'Come by', away: 'Away', walk_on: 'Walk on', easy: 'Easy', steady: 'Steady', lie_down: 'Lie down', stand: 'Stand', stay_there: 'Stay there',
  that_ll_do: 'That\'ll do', get_out: 'Get out', get_back: 'Get back', look_back: 'Look back', bark: 'Bark', shove: 'Shove', battle_stations: 'Battle stations',
  nip: 'Heel nip', takeThis: 'Take this', turn: 'Turn', leaveIt: 'Leave it', takeThese: 'Take these', takeThose: 'Take those', getIn: 'Get in', leaveThese: 'Leave these',
};

/** What an input is, as `MEANS` and the special buttons know it: a command's verb, or `takeThis`, `takeThose`… */
/**
 * What a demo or a tutorial says before its first command (src/ui/replay.ts): what the game is for, and what the
 * player has to do it with. A game with no words of its own here gets the pasture's.
 */
const GOALS: Partial<Record<Mode, string>> = {
  pasture: 'Get the whole flock out through the gate. You command the dog; the sheep move away from him. Gather them, then drive them out. Calm work scores more.',
  competition: 'Take the flock through the numbered gates in order, then out the last one. You command the dog; the sheep move away from him. Calm work scores more.',
};
export const goalOf = (mode: Mode): string => GOALS[mode] ?? GOALS.pasture!;

/**
 * A tutorial's stop at a bull (owner 2026-11-30, in his words): the popup, whose `ok` ends the tutorial where it
 * stands, and what then flashes three times over the field: the player has the dog from there (src/ui/replay.ts).
 */
export const BULL_SAID = "Bulls be bullin'. Deal with it.";
export const HANDOVER_SAID = 'YOU HAVE THE DOG';

/** What the opening says about how the game will be watched. */
export const watchSays = (tutorial: boolean): string =>
  tutorial ? 'The game stops before each command and explains it. Press the lit button to give it.' : 'The game stops before each command and explains it. Press ok to carry on.';

export function inputKey(input: RunInput): string {
  if (input[1] === 'cmd') return input[2];
  if (input[1] === 'takeThese') return input[2] === 1 ? 'takeThose' : 'takeThese';
  return input[1];
}

const sheepAre = (n: number) => (n === 1 ? 'One sheep is' : `${n} sheep are`);

function flankWhy(r: Reading, opts: CommandOpts): string {
  const o = AUTO_DEFAULTS;
  const deg = Math.round(Math.abs(r.off));
  let why: string;
  if (r.spread > o.gatherOn) why = 'The flock is strung out. He goes round the back to gather it.';
  else if (deg > o.steerDeg) why = `The dog is ${deg > 135 ? 'in front of' : 'beside'} the flock. He goes round to get behind it.`;
  else if (r.spread > o.gatherOff) why = 'The flock is loose. A flank tucks the stragglers in.';
  else why = `He is nearly behind them. A small flank fixes the line to ${r.what}.`;
  if (opts.easy) why += ' At a walk, so the sheep stay calm.';
  return why;
}

function why(key: string, r: Reading, opts: CommandOpts): string {
  const o = AUTO_DEFAULTS;
  const deg = Math.round(Math.abs(r.off));
  const flanking = r.command === 'come_by' || r.command === 'away';
  const atPen = r.penDist < o.easyFromPen;
  switch (key) {
    case 'come_by':
    case 'away':
      return flankWhy(r, opts);
    case 'walk_on':
      if (deg <= o.steerDegFar) return `He is behind the flock, facing ${r.what}. Now he pushes.`;
      return `He is not behind the flock yet. He comes in behind it, then pushes it to ${r.what}.`; // (the sim's walk on trails the flock opposite the goal)
    case 'easy':
      if (atPen) return 'Rushed sheep split round the gate. At a walk they go through.';
      if (r.panics > 0 || r.stress > 0.4) return 'The sheep are worked up. Less pressure lets them settle.';
      if (r.objDist < o.steerNear) return `${r.what[0]!.toUpperCase()}${r.what.slice(1)} is close. Slowly, so they go through together.`;
      return 'Half pace keeps them walking, not running.';
    case 'steady':
      return 'Easy was still too much. He slows again.';
    case 'lie_down': {
      let text: string;
      if (r.panics > 0) text = `${sheepAre(r.panics)} panicking. He drops until they settle.`;
      else if (r.penDist < o.noGatherFromPen) text = 'They are going out through the gate. He drops and lets them walk.';
      else if (flanking) text = 'He is where you want him. The drop stops him there.';
      else text = 'Pressure off, so the flock can settle.';
      if (opts.side) text += ` His eye is to the ${opts.side < 0 ? 'left' : 'right'}, to shut that side.`;
      return text;
    }
    case 'stay_there':
      return flanking ? 'He has gone far enough round. He stops there, on his feet, and the sheep draw together.' : 'He holds his place, on his feet, and the sheep settle.';
    case 'stand':
      return atPen ? 'One step more would scatter them. His eye moves the last ones through.' : 'He holds them where they are without moving them on.';
    case 'that_ll_do':
      return r.finished || r.working === 0 ? 'Every sheep is out. Done.' : 'He is called off so the sheep can settle.';
    case 'get_out':
      return 'He was close enough to disturb them. Wider, they stay put.';
    case 'get_back':
      return 'He was too close. From further off he is gentler.';
    case 'look_back':
      return 'The flock has split. He goes back for the ones behind him.';
    case 'bark':
    case 'shove':
      return 'The sheep in front of him are not moving.';
    case 'battle_stations':
      return 'Wolves are at the fence.';
    case 'nip':
      return 'A ram is facing him. Press when the marker is on the green.';
    case 'takeThis':
      return 'She is at the edge of the flock and inside his ring.';
    case 'turn':
      return 'The marker is on the green: she is facing away from her group.';
    case 'leaveIt':
      return 'Done with her. Back to the whole flock.';
    case 'takeThese':
    case 'takeThose':
      return 'The group stands apart and inside his ring.';
    case 'getIn':
      return 'The group is a line with a gap in it. He can cut it.';
    case 'leaveThese':
      return 'Done with this group. Back to the whole flock.';
    default:
      return 'The handler gives it here.';
  }
}

/** The lesson of one recorded input, read from the game as it stands just before the input is given. */
export function lessonFor(sim: FlockSim, input: RunInput): Lesson {
  const key = inputKey(input);
  const opts: CommandOpts = input[1] === 'cmd' ? (input[3] ?? {}) : {};
  let name = NAMES[key] ?? key.replace(/_/g, ' ');
  if (opts.easy && (key === 'come_by' || key === 'away')) name += ', easy';
  if (opts.side && key === 'lie_down') name += opts.side < 0 ? ', eye left' : ', eye right';
  const press = input[1] === 'cmd' ? arcadeName(key, opts) : key;
  return { name, means: MEANS[key] ?? 'A command to the dog.', why: why(key, readField(sim), opts), keys: KEYS[press] ?? '' };
}

/** Flank and lie down as the arcold pad's buttons and the command keys name them: `come_by_easy`, `lie_down_left`. */
function arcadeName(verb: string, opts: CommandOpts): string {
  if (opts.easy && (verb === 'come_by' || verb === 'away')) return `${verb}_easy`;
  if (opts.side && verb === 'lie_down') return opts.side < 0 ? 'lie_down_left' : 'lie_down_right';
  return verb;
}

/**
 * The presses that give a recorded input, best first, in the pad's own words: `data-cmd` names for a command (what a
 * pad button and a command key send, app.ts `issue`), the special button's name otherwise (controls.ts `SpecialId`).
 * A recording may have been made on the other pad: a gentle flank is one button on the arcold pad, and on the
 * shepherd pad Easy while he is on that flank. The tutorial (src/ui/replay.ts) lights the first of these that is on
 * the page and takes that press, or its key.
 */
export function pressesFor(input: RunInput, dog: { command: string; lieSide?: number }): string[] {
  if (input[1] !== 'cmd') return [inputKey(input)];
  const verb = input[2];
  const opts = input[3] ?? {};
  const list = [arcadeName(verb, opts)];
  if (opts.easy && verb === dog.command) list.push('easy'); // the shepherd pad's easy follows the flank he is on
  // …and the arcade pad's gets him up off a lie down into the gentle flank of the side his eye is on
  if (opts.easy && dog.command === 'lie_down' && (dog.lieSide ?? 0) === (verb === 'come_by' ? -1 : verb === 'away' ? 1 : NaN)) list.push('easy');
  if (verb === 'steady' || verb === 'stay_there') list.push('easy'); // (stay there is the arcade pad's Easy button, pressed a third time) // steady stands where easy was; the arcold pad has only easy (⇧↑ gives steady off it)
  if (!list.includes(verb)) list.push(verb);
  return list;
}

/**
 * The lesson of a moment (`Moment`): `means` is what the bull, or the confrontation, is; `why` is what it asks of
 * the handler now. No key: nothing is pressed. It never says what a sheep is worth (owner 2026-11-25): the sheep
 * guide and the sheep card have that.
 */
export function momentLesson(sim: FlockSim, m: Moment): Lesson {
  if (m.kind === 'strike') {
    const dog = sim.dog as { command: string; flankEasy?: boolean; pace?: number };
    const max = Math.round(Number(sim.p.strikeMax) || 0);
    const flatOut = (dog.command === 'come_by' || dog.command === 'away') && !dog.flankEasy && !dog.pace;
    return {
      name: 'Strike',
      means: `The dog frightened the sheep: several panicked at once, or one ran into the fence. That is bad.${max > 0 ? ` ${max === 3 ? 'Three' : max} strikes end the game, and` : ''} ${max > 0 ? 'f' : 'F'}rightened sheep score less.`,
      why: `${flatOut ? 'He went by them at full pace, close in.' : 'They were pushed too hard.'} You want the flock to stay calm. Slow him down with Easy before he gets to sheep.`,
      keys: '',
    };
  }
  if (m.kind === 'bull') {
    return {
      name: 'Bull',
      means: 'A bull wanders where he likes. Nothing moves him, and sheep steer round him.',
      why: `He is in the way of ${readField(sim).what}. Go to one side of him, or wait until he moves.`,
      keys: '',
    };
  }
  if (m.of === 'ram') {
    return {
      name: 'Stand-off',
      means: 'A ram is facing the dog. Press Heel nip when the marker is on the green. Too early and he stamps or trots off, and you lose points.',
      why: 'The dog pressed him from close in. The green gets harder to hit the longer you wait.',
      keys: '',
    };
  }
  return {
    name: 'Bellwether: face to face',
    means: 'She stops and faces a dog this close. Nothing to press: she soon gives way.',
    why: 'Watch which way she goes. The sheep near her follow.',
    keys: '',
  };
}
