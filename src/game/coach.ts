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
 * A stop of a demo or a tutorial that is not at a command (playback.ts `moment`): a special sheep of a kind not met
 * yet has come inside the dog's pressure radius (`near`), or a ram's or a bellwether's confrontation with the dog is
 * about to play (`confront`), or a bull is turning a sheep aside for the first time (`bull`: `sheep` is that sheep,
 * `of` is `bull`). `sheep`: its index in the sim; `of`: its kind (`ram`, `bell`, `golden`…).
 */
export interface Moment {
  kind: 'near' | 'confront' | 'bull';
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

const FLANK_MEANS = (way: string) =>
  `A flank: the dog runs round the outside of the flock, ${way} as seen from above. It moves the dog, not the sheep: it puts him where the handler wants to push from.`;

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
  walk_on: 'The drive: the dog walks straight in on the sheep and they move directly away from him. Wherever he stands, the flock goes the opposite way.',
  easy: 'Slow down: the same work at about half pace. Less pressure on the sheep, so they walk and do not run.',
  steady: 'Slower still, and further off the sheep. Also called "take time".',
  lie_down: 'The stop: the dog drops where he is and his pressure comes off the sheep. His stare still holds the ones straight in front of him.',
  stand: 'A stop on his feet: he holds his ground and leans on the sheep with his eye, so they ease away without him taking a step.',
  stay_there: 'A stop: he holds where he is.',
  that_ll_do: 'The recall: the dog takes his eye off the sheep and comes back to the handler. It ends a piece of work.',
  get_out: 'Wider: the dog swings out and finishes his flank on a bigger ring, beyond the distance at which the sheep react to him.',
  get_back: 'Give them room: the dog backs off the sheep and carries on with the same job from further away.',
  look_back: 'Sheep have been left behind: the dog leaves the group he has and goes back for them.',
  bark: 'A bark: a short burst of extra pressure to shift sheep that will not move.',
  shove: 'A shove: a short hard push at sheep that are standing their ground.',
  battle_stations: 'Not a shepherd\'s command: the dog runs to a fence gun and shoots at the wolves.',
  nip: 'The grip: a nip at the heel of a ram that has turned to face the dog and will not move. A trial judge allows it only on a sheep that is standing the dog off.',
  takeThis: 'The single: the dog goes in on one sheep to work her apart from the rest.',
  turn: 'Turning the single: the dog takes her head and turns her away from her group, at the moment she is facing the right way.',
  leaveIt: 'The dog lets go of the single sheep he had and works the whole flock again.',
  takeThese: 'The shed: a small group standing apart from the flock becomes the dog\'s flock, and he works it alone.',
  takeThose: 'The shed: of two small groups, the further one becomes the dog\'s flock, and he works it alone.',
  getIn: 'The shed, coming through: the dog runs through a gap in a line of sheep and splits it in two.',
  leaveThese: 'The dog lets go of the group he had shed and works the whole flock again.',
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
  pasture: 'Take the whole flock out of the pasture. You are the shepherd: you never touch a sheep. You tell the dog where to go, and the sheep move away from him. Send him round the flock to gather it, then walk him up behind it to drive it out through the gate. Calm, quiet work scores more than a rush.',
  competition: 'A sheepdog trial: take the flock through the numbered gates, in order, and then out of the pasture through the last one. You are the shepherd: you never touch a sheep. You tell the dog where to go, and the sheep move away from him. Calm, quiet work scores more than a rush.',
};
export const goalOf = (mode: Mode): string => GOALS[mode] ?? GOALS.pasture!;

/** What the opening says about how the game will be watched. */
export const watchSays = (tutorial: boolean): string =>
  tutorial ? 'The game stops before each command and says what it means and why it is given now. Press the lit button on the pad to give it yourself.' : 'The game stops before each command and says what it means and why it is given now. Press ok to carry on.';

export function inputKey(input: RunInput): string {
  if (input[1] === 'cmd') return input[2];
  if (input[1] === 'takeThese') return input[2] === 1 ? 'takeThose' : 'takeThese';
  return input[1];
}

const sheepAre = (n: number) => (n === 1 ? 'One sheep is' : `${n} sheep are`);

function flankWhy(r: Reading, sign: 1 | -1, opts: CommandOpts): string {
  const o = AUTO_DEFAULTS;
  const way = sign > 0 ? 'clockwise' : 'anticlockwise';
  const deg = Math.round(Math.abs(r.off));
  // going round the way that closes the angle is the short way; from dead in front either way is as long
  const short = deg < 166 && (r.off > 0 ? -1 : 1) === sign;
  let why: string;
  // where he is against the spot behind the flock, in words
  const where = deg > 135 ? `in front of the flock, between the sheep and ${r.what}` : deg > 60 ? `out to the side of the flock, not behind it for ${r.what}` : `a little to one side of the line through the flock to ${r.what}`;
  if (r.spread > o.gatherOn) why = `The flock is strung out, not one bunch. He goes round the back of it, ${way}, to gather them before they are driven anywhere.`;
  else if (deg > o.steerDeg) why = `The dog is ${where}. A push from here would send them wide, so he goes round ${way}${short ? ', the short way,' : ''} to get behind them.`;
  else if (r.spread > o.gatherOff) why = `The flock is loose. A flank ${way} round the back tucks the stragglers in.`;
  else why = `He is nearly behind them for ${r.what}. A small flank ${way} corrects the line: the flanks are the steering.`;
  if (opts.easy) why += ' At a walk, so the sheep hardly notice him move.';
  return why;
}

function why(key: string, r: Reading, opts: CommandOpts): string {
  const o = AUTO_DEFAULTS;
  const deg = Math.round(Math.abs(r.off));
  const flanking = r.command === 'come_by' || r.command === 'away';
  const atPen = r.penDist < o.easyFromPen;
  switch (key) {
    case 'come_by':
      return flankWhy(r, 1, opts);
    case 'away':
      return flankWhy(r, -1, opts);
    case 'walk_on':
      if (deg <= o.steerDegFar) return `He is behind the flock with ${r.what} on the far side of them. Now he pushes, and they go straight to it.`;
      return `He is ${deg > 60 ? 'well off to the side of the flock' : 'not quite behind the flock'}, so this push carries them to one side of ${r.what}. Watch for a flank to put it right.`;
    case 'easy':
      if (atPen) return 'The flock is at the gate out of the pasture. Sheep that are rushed here split round it; at a walk they file through.';
      if (r.panics > 0 || r.stress > 0.4) return 'The sheep are worked up. Half the pressure lets them settle and keeps them moving.';
      if (r.objDist < o.steerNear) return `The flock is coming up to ${r.what}. Slowly, so they go through together and nobody breaks round it.`;
      return 'Half pace keeps the flock walking the way it is going without winding it up.';
    case 'steady':
      return 'Easy was still too much for them: he slows again and gives them more room.';
    case 'lie_down': {
      let text: string;
      if (r.panics > 0) text = `${sheepAre(r.panics)} panicking. The drop takes his pressure off until they settle; pressing on would scatter them.`;
      else if (r.penDist < o.noGatherFromPen) text = 'They are filing out through the gate. He drops and lets them walk through by themselves: pressure now would burst them apart round it.';
      else if (flanking) text = 'He has got round to where the handler wants him. The drop stops the flank there.';
      else text = 'The pressure comes off so the flock can slow down and settle before the next move.';
      if (opts.side) text += ` His eye is turned to his ${opts.side < 0 ? 'left' : 'right'}, to shut that side.`;
      return text;
    }
    case 'stand':
      return atPen ? 'At the gate out a step too many scatters them. He holds his ground and lets his eye move the last of them through.' : 'He holds his ground: enough pressure to keep them where they are, not enough to move them on.';
    case 'that_ll_do':
      return r.finished || r.working === 0 ? 'Every sheep is in. The work is done.' : 'The handler calls him off the sheep, to let them settle and start again from a clean position.';
    case 'get_out':
      return 'On this ring he was close enough to disturb the sheep as he went round. Wider, they stay where they are.';
    case 'get_back':
      return 'He was too close for what comes next. From further off the same pressure is gentler.';
    case 'look_back':
      return 'The flock has split and some are behind him. He goes back for them before the others get any further.';
    case 'bark':
    case 'shove':
      return 'The sheep in front of him are not giving way to his walk.';
    case 'battle_stations':
      return 'Wolves are at the fence.';
    case 'nip':
      return 'A ram has turned to face him and will not go. The handler presses as the marker comes onto the green.';
    case 'takeThis':
      return 'She is at the edge of the flock and inside his ring: near enough to go in on.';
    case 'turn':
      return 'The marker going round her is on the green: she is facing away from her group, so turned now she walks off from it.';
    case 'leaveIt':
      return 'The handler has done with her and wants the whole flock again.';
    case 'takeThese':
    case 'takeThose':
      return 'The group stands apart from the others and inside his ring: it can be taken as it is.';
    case 'getIn':
      return 'His pressure has flattened the group into a line with a gap in it. A line can be cut; a round bunch cannot.';
    case 'leaveThese':
      return 'The handler has done with this group and wants the whole flock again.';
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

/** Flank and lie down as the arcade pad's buttons and the command keys name them: `come_by_easy`, `lie_down_left`. */
function arcadeName(verb: string, opts: CommandOpts): string {
  if (opts.easy && (verb === 'come_by' || verb === 'away')) return `${verb}_easy`;
  if (opts.side && verb === 'lie_down') return opts.side < 0 ? 'lie_down_left' : 'lie_down_right';
  return verb;
}

/**
 * The presses that give a recorded input, best first, in the pad's own words: `data-cmd` names for a command (what a
 * pad button and a command key send, app.ts `issue`), the special button's name otherwise (controls.ts `SpecialId`).
 * A recording may have been made on the other pad: a gentle flank is one button on the arcade pad, and on the
 * shepherd pad Easy while he is on that flank. The tutorial (src/ui/replay.ts) lights the first of these that is on
 * the page and takes that press, or its key.
 */
export function pressesFor(input: RunInput, dog: { command: string }): string[] {
  if (input[1] !== 'cmd') return [inputKey(input)];
  const verb = input[2];
  const opts = input[3] ?? {};
  const list = [arcadeName(verb, opts)];
  if (opts.easy && verb === dog.command) list.push('easy'); // the shepherd pad's easy follows the flank he is on
  if (verb === 'steady') list.push('easy'); // steady stands where easy was; the arcade pad has only easy (⇧↑ gives steady off it)
  if (!list.includes(verb)) list.push(verb);
  return list;
}

const KIND_NAMES: Record<string, string> = { golden: 'Golden ewe', lamb: 'Lamb', ram: 'Ram', black: 'Black sheep', bell: 'Bellwether', yearling: 'Yearling' };

/** "3 times an ordinary sheep", from the sim's own worth of the kind. */
const worth = (n: unknown) => `${String(n)} times an ordinary sheep`;

/**
 * The lesson of a moment (`Moment`): `means` is what the sheep, or the confrontation, is; `why` is what it asks of
 * the handler now. Read from the sim's own values, as a command's is. No key: nothing is pressed.
 */
export function momentLesson(sim: FlockSim, m: Moment): Lesson {
  const p = sim.p;
  const name = KIND_NAMES[m.of] ?? m.of;
  let means = 'A special sheep: she does not behave as the ewes round her do.';
  let now = 'She has come inside the dog\'s pressure.';
  if (m.kind === 'bull') {
    return {
      name: 'Bull',
      means: 'A bull wanders the pasture on his own: he grazes, then ambles to a new spot. Nothing moves him, not the dog and not the sheep. To the flock he is a rock that walks: sheep steer wide round him, and the dog cannot work sheep that are on the far side of him.',
      why: `He is in the flock's way: the sheep nearest him are turning aside to give him room, and a flock that meets him square splits round him. The line to ${readField(sim).what} is taken to one side of him, or the dog holds them until he has moved on.`,
      keys: '',
    };
  }
  if (m.kind === 'confront') {
    if (m.of === 'ram') {
      return {
        name: 'Stand-off',
        means: 'A ram that will not give way turns and faces the dog. The dog creeps in on him, crouched, and a marker sweeps a bar from feint to nip and back. Heel nip, pressed with the marker on the green at the nip end, bites his heel and sends him off. Pressed in the stomp band below it, the ram rears and stamps at the dog, points are lost and it starts again. Lower still, or no press at all, is a feint: he trots off un-nipped, for a smaller loss.',
        why: 'The dog pressed this ram from close in and he stood his ground. He is settled before the flock is moved on. The stomp band widens as the dog creeps nearer, so the press gets harder the longer it is left.',
        keys: '',
      };
    }
    return {
      name: `${name}: face to face`,
      means: 'The bellwether does not run from a dog this close: she stops and faces him. He holds her with his eye for a moment, and nothing is pressed. Then she gives way, and she will not face him again until he has been away from her.',
      why: 'The dog has come right up to her. Watch which way she goes when she gives way: the sheep near her go with her.',
      keys: '',
    };
  }
  switch (m.of) {
    case 'golden':
      means = `A golden ewe is worth ${worth(p.goldenMult)} when she goes out through the gate. She can also be worked alone: while she is inside the gold ring round the dog, Take This sends him in on her, and her game, the turn, starts.`;
      now = 'She has come inside the dog\'s pressure, so she moves off him as the others do. Watch for the gold ring round the dog: inside it she can be taken.';
      break;
    case 'lamb':
      means = `A lamb keeps to its mother. It is worth ${worth(p.lambMult)} if it goes out through the gate right behind her.`;
      now = 'The dog\'s pressure has reached it. Move the mother and the lamb comes with her; part them and it pulls back towards her.';
      break;
    case 'ram':
      means = `A ram feels less of the dog than the ewes do, and he is slower. Pressed from close up he stops, turns and faces the dog: a stand-off. He is worth ${worth(p.ramMult)} when he goes out through the gate.`;
      now = 'He is inside the dog\'s pressure now. A dog that keeps coming straight at him makes him stand; a dog that stays wide, or lies down and waits, lets him give way.';
      break;
    case 'black':
      means = `A black sheep feels the dog more than the others and startles sooner, and when she panics the sheep near her are spooked too. She is worth ${worth(p.blackMult)} when she goes out through the gate.`;
      now = 'She is inside the dog\'s pressure. She is worked gently and from further off, so that she does not set the others running.';
      break;
    case 'bell':
      means = `The bellwether leads: the sheep near her follow where she goes. She is worth ${worth(p.bellMult)} if she is the first sheep out through the gate.`;
      now = 'She is inside the dog\'s pressure, so she can be steered: move her and the sheep round her come too. If the dog gets right up to her she stops and faces him.';
      break;
    case 'yearling':
      means = `A yearling is young and skittish: she runs from the dog from much further off than the others. She is worth ${worth(p.yearlingMult)} only if she goes out calm.`;
      now = 'The dog is nearer to her than she likes. She is worked slowly and from a distance: rushed out through the gate she is worth no more than any other sheep.';
      break;
  }
  return { name, means, why: now, keys: '' };
}
