import type { Rng } from '../../core/rng';

/**
 * The game's sound rules, ported from Jason's web/sheep/lib/sheep-audio.js (2026-11-19). Pure:
 * no DOM, no Web Audio, so Vitest checks them in Node. The player (backend.ts, grain.ts) makes
 * the sound; the controller (sheep-audio.ts) feeds these rules from the session each tick.
 *
 *   Audio rule (Jason 2026-11-19, Vision v_vhqc2 / vdc_01a1f608748f7166bd30bf161cd9770f):
 *   every sound with a source in the world (dog, sheep, shepherd, …) is mono and pans
 *   left/right with where its source is on screen, following it as it moves. Ambience, music
 *   and stings are not positioned.
 *
 *   1 The shepherd speaks every command given (v_bya97): the pad's own words → a line.
 *   2 When the dog is really messing up (a strike, or bolting far out from the flock) the
 *     shepherd swears at him (Shepherd.MessUp.*); a "swearing" button turns that off, saved
 *     in this browser. The dog whines after each mess-up the shepherd notices, swearing or not.
 *     Smaller slips (the flock splitting, a sheep straying, a sheep pushed hard, a bonus goal
 *     lost) get a short mutter now and then, and the dog a whine now and then (Jason 2026-11-19).
 *   3 The flock and the dog (from the Sheep Sound Board; files in web/sheep/audio/sfx): bleats
 *     follow how worked up the flock is; per-sheep pitch; distance makes a bleat quieter,
 *     duller and more reverberant; far sheep use the far-field bleats; a sheep the dog rushes
 *     lets out a louder, scared bleat; the rustle of the flock moving is one grain-player voice
 *     per moving sheep (up to ten); panting follows how hard he has been working and plays faster the faster he runs;
 *     the field background loops under everything.
 *
 *   Where the files come from (Jason 2026-11-19): Weld's audio slots and script lines hold them
 *   (source, licence, review); these rules and backend.ts decide how they play. A slot's file is
 *   played through this game's own chain, never handed to Weld's runtime.
 */

export interface Pt {
  x: number;
  y: number;
}

/** What the sound reads of a sheep (the sim's own objects; read only). */
export interface AudioSheep {
  pos: Pt;
  vel: Pt;
  stress: number;
  panic?: unknown;
  down?: unknown;
  /** through the gate already (out of play). */
  through?: unknown;
  /** time spent outside the main group (s). */
  stragTime?: number;
}

/** What the sound reads of the sim (read only). */
export interface AudioSim {
  p: { canvasW: number; canvasH: number; walkSpeed?: number; dogVMax?: number; T_straggle?: number };
  run: { t: number; finished?: boolean; split?: number } | null;
  sideObjectives?: { state: string }[];
  sheep: AudioSheep[];
  dog: { pos: Pt; vel: Pt; command: string; owner?: Pt } | null;
  home?: Pt;
  hull: Pt[];
  distToHull(p: Pt): number;
}

// ---- the files --------------------------------------------------------------------------------

/** Every key → its takes, as paths under web/sheep/audio/ (named by key, as the prototype has them). */
export const FILES: Record<string, string[]> = {
  'Shepherd.Command.ComeBy': ['shepherd/Command.ComeBy.mp3'],
  'Shepherd.Command.ComeEasy': ['shepherd/Command.ComeEasy.mp3'],
  'Shepherd.Command.Away': ['shepherd/Command.Away.mp3'],
  'Shepherd.Command.AwayEasy': ['shepherd/Command.AwayEasy.mp3'],
  'Shepherd.Command.WalkOn': ['shepherd/Command.WalkOn.mp3'],
  'Shepherd.Command.Easy': ['shepherd/Command.Easy.mp3'],
  'Shepherd.Command.LieDown': ['shepherd/Command.LieDown.mp3'],
  'Shepherd.Command.LeftDown': ['shepherd/Command.LeftDown.mp3'],
  'Shepherd.Command.RightDown': ['shepherd/Command.RightDown.mp3'],
  'Shepherd.Command.ThatllDo': ['shepherd/Command.ThatllDo.mp3'],
  'Shepherd.Command.Shove': ['shepherd/Command.Shove.mp3'],
  'Shepherd.Command.Bark': ['shepherd/Command.Bark.mp3'],
  'Shepherd.Command.Lean': ['shepherd/Command.Lean.mp3'],
  'Shepherd.Command.HumpAway': ['shepherd/Command.HumpAway.mp3'],
  'Shepherd.MessUp.FuckingMutt': ['shepherd/MessUp.FuckingMutt.mp3'],
  'Shepherd.MessUp.WhereIsHeGoing': ['shepherd/MessUp.WhereIsHeGoing.mp3', 'shepherd/MessUp.WhereIsHeGoing-2.mp3'],
  'Shepherd.MessUp.MyCat': ['shepherd/MessUp.MyCat.mp3'],
  'Shepherd.MessUp.WhatsWrong': ['shepherd/MessUp.WhatsWrong.mp3'],
  'Shepherd.MessUp.FuckingDog': ['shepherd/MessUp.FuckingDog.mp3'],
  'Shepherd.MessUp.GetOverHere': ['shepherd/MessUp.GetOverHere.mp3'],
};

/** World sound effects: key → how many takes (sfx/<key>-<n>.mp3), each already leveled to its target. */
export const SFX: Record<string, number> = {
  'Sheep.BleatCalm': 3,
  'Sheep.BleatAlarm': 1,
  'Sheep.BleatFar': 11,
  'Sheep.Move': 1,
  'Dog.Pant': 1,
  'Dog.Whine': 3,
  'Pasture.Bed': 1,
};
for (const [k, n] of Object.entries(SFX)) FILES[k] = Array.from({ length: n }, (_, i) => `sfx/${k}-${i + 1}.mp3`);

/** The pad's words (src/ui/format.ts commandLabel) → the line the shepherd says. */
export const COMMAND_LINES: Record<string, string> = {
  'COME BY': 'ComeBy',
  'COME EASY': 'ComeEasy',
  AWAY: 'Away',
  'AWAY EASY': 'AwayEasy',
  'WALK ON': 'WalkOn',
  EASY: 'Easy',
  'LIE DOWN': 'LieDown',
  'LEFT DOWN': 'LeftDown',
  'RIGHT DOWN': 'RightDown',
  "THAT'LL DO": 'ThatllDo',
  SHOVE: 'Shove',
  BARK: 'Bark',
  LEAN: 'Lean',
  'HUMP AWAY': 'HumpAway',
};

/** The key the shepherd says for a pad label, or null (BATTLE STATIONS, HEEL NIP: no line). */
export function commandKey(label: string): string | null {
  const line = COMMAND_LINES[label];
  return line ? `Shepherd.Command.${line}` : null;
}

export const MESS_UP = ['FuckingMutt', 'WhereIsHeGoing', 'MyCat', 'WhatsWrong', 'FuckingDog', 'GetOverHere'].map((k) => `Shepherd.MessUp.${k}`);
/** The smaller slips get the short mutters, not the big rants. */
export const SLIP = ['WhatsWrong', 'WhereIsHeGoing', 'FuckingMutt', 'FuckingDog'].map((k) => `Shepherd.MessUp.${k}`);

// ---- the numbers (the prototype's SheepAudio.tune) ------------------------------------------------

export interface BleatMood {
  /** s between two bleats anywhere in the flock (a fresh random gap each time). */
  gap: [number, number];
  /** how many at once. */
  max: number;
  /** s a sheep then stays quiet. */
  wait: [number, number];
  /** the chance of the long alarmed baa. */
  alarm: number;
  /** a little more level the more worked up it is (Jason: "a bit, but not a lot"). */
  db: number;
}

export type FlockMood = 'still' | 'moving' | 'pressed' | 'panic';

export const TUNE = {
  farFrac: 0.3, // "way away": the dog is this share of the field's short side out from the flock's edge ...
  farMinPx: 220, // ... and at least this far
  holdSecs: 1.0, // ... still heading away for this long
  cooldownSecs: 12, // then the shepherd keeps quiet about it for this long
  panWidth: 0.85, // a source at the screen's edge pans this far (1 = hard left / right)
  bleatMood: {
    still: { gap: [30, 70], max: 1, wait: [20, 60], alarm: 0, db: 0 },
    moving: { gap: [4, 10], max: 2, wait: [8, 20], alarm: 0, db: 0 },
    pressed: { gap: [1.5, 3.5], max: 2, wait: [4, 10], alarm: 0.25, db: 1 },
    panic: { gap: [0.4, 1.2], max: 3, wait: [1.5, 4], alarm: 0.6, db: 2 }, // gap shrinks toward 0.4 s and level rises up to 1 dB more as more sheep panic
  } as Record<FlockMood, BleatMood>,
  movingAt: 0.45, // a sheep is moving above this share of walking pace (27 px/s: above grazing and the idle cap)
  pressed: 0.3, // sheep.stress above this counts as pressed
  pressedFlock: 2, // this many pressed sheep make the flock "pressed"
  movingFlock: 0.1, // this share of the flock moving makes it "moving"
  bleatDb: -4, // the sheep sit this far under their leveled files
  farFrom: 0.6, // distance share beyond which a sheep uses the far recordings
  near3d: 1.2, // 3D: camera distance (× the field's short side) that is "near" (the home view puts the flock 1.3-1.8 short sides away)
  span3d: 0.8, // ... and how much further is "far"
  span2d: 0.9, // 2D: distance from the dog (× the field's short side) that is "far" (no 2D page in this game; kept for parity)
  chewVoices: 10, // the rustle: how many moving sheep get their own voice (the fastest)
  chewDb: 3, // ... each one's level at walking pace
  chewFrom: 0.12, // a sheep rustles once it moves at this share of walking pace
  pantDb: 0,
  pantSlow: 0.75, // the panting's playback speed (pitch kept) with the dog at a walk ...
  pantFast: 1.6, // ... and flat out
  // slips: not a strike, just not perfect (Jason 2026-11-19)
  slipChance: 0.4, // each slip's chance of a muttered swear ...
  slipGapSecs: 25, // ... at most one per this long ...
  slipFromSecs: 8, // ... none in a run's first seconds
  slipStress: 0.6, // a sheep this stressed (not panicking) is "pushed hard"
  slipWhineChance: 0.5, // each slip's chance of a whine from the dog ...
  slipWhineGapSecs: 15, // ... at most one per this long
  // a sheep the dog rushes: a louder, scared bleat (Jason 2026-11-19)
  startleNear: 0.1, // the dog within this share of the field's short side ...
  startleSpeed: 0.65, // ... and the sheep jumping to this share of walking pace (sheep top out near 1) ...
  startleJump: 0.35, // ... by at least this much in a moment
  startleGapSecs: 2.5, // at most one startle per this long ...
  startleMax: 2, // ... of up to this many sheep at once
  startleDb: 4, // this much over a normal bleat
  bedDb: 0,
  whineDelay: 1.6, // s after a mess-up
  barkDelay: 0.35, // s after the shepherd's "Bark!": the dog answers his call (Dog.Bark)
  swearDelay: 0.35, // s: a beat after the mistake, and never over a command
};
export type Tune = typeof TUNE;

// ---- small maths -------------------------------------------------------------------------------

export const dbToGain = (db: number): number => (db <= -100 ? 0 : Math.pow(10, db / 20));
export const clamp01 = (v: number): number => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
/** Distance share → level: 0 .. -18 dB. */
export const distDb = (d: number): number => -20 * Math.log10(1 + 7 * d);
/** Distance share → low-pass cutoff: 18 kHz .. 1.8 kHz. */
export const cutoff = (d: number): number => 18000 * Math.pow(0.1, d);
/** Distance share → reverb send. */
export const wet = (d: number): number => 0.04 + 0.5 * d;
const rand = (rng: Rng, [a, b]: readonly [number, number]) => rng.range(a, b);

/** The pan for a point at screen side `s` (-1 left .. 1 right, from the camera projection). */
export function panOf(s: number, tune: Tune = TUNE): number {
  return Math.max(-1, Math.min(1, Number.isFinite(s) ? s : 0)) * tune.panWidth;
}

/**
 * How far a field point is: 0 beside the camera .. 1 across the field. `camDist` is its
 * distance from the camera (3D); without one, the distance from the dog (the 2D page's rule).
 */
export function distShare(sim: AudioSim, pt: Pt | null | undefined, camDist: number | null, tune: Tune = TUNE): number {
  if (!pt) return 0;
  const S = Math.min(sim.p.canvasW, sim.p.canvasH);
  if (camDist !== null) return clamp01((camDist - tune.near3d * S) / (tune.span3d * S));
  const dg = sim.dog?.pos;
  return dg ? clamp01(Math.hypot(pt.x - dg.x, pt.y - dg.y) / (tune.span2d * S)) : 0;
}

/** The level, cutoff, reverb send and pan of a voice at distance share `d` and screen side `side` (null: not positioned). */
export function placement(gainDb: number, d: number | null, side: number | null, tune: Tune = TUNE): { gain: number; cutoff: number; wet: number; pan: number } {
  if (d === null) return { gain: dbToGain(gainDb), cutoff: 20000, wet: 0.02, pan: 0 };
  return { gain: dbToGain(gainDb + distDb(d)), cutoff: cutoff(d), wet: wet(d), pan: side === null ? 0 : panOf(side, tune) };
}

/** A take of `key` that is not the one played last (when there are two or more). */
export class TakePicker {
  private readonly last = new Map<string, number>();
  pick(key: string, n: number, rng: Rng): number {
    let i = Math.floor(rng.next() * n);
    if (n > 1 && i === this.last.get(key)) i = (i + 1) % n;
    this.last.set(key, i);
    return i;
  }
}

// ---- 3 bleats ------------------------------------------------------------------------------------

/** A sheep's own state: 3 panicking, 2 pressed by the dog, 1 moving, 0 standing. */
export function moodOf(s: AudioSheep, walk: number, tune: Tune = TUNE): number {
  if (s.panic) return 3;
  if (s.stress > tune.pressed) return 2;
  return Math.hypot(s.vel.x, s.vel.y) > tune.movingAt * walk ? 1 : 0;
}

/** The flock's mood from its sheep's moods, and the share panicking. */
export function flockMoodOf(moods: readonly number[], tune: Tune = TUNE): { mood: FlockMood; panicShare: number } {
  const n = moods.length;
  const count = (k: number) => moods.filter((m) => m >= k).length;
  const panicShare = n ? count(3) / n : 0;
  const mood: FlockMood = count(3) ? 'panic' : count(2) >= tune.pressedFlock ? 'pressed' : n && count(1) / n > tune.movingFlock ? 'moving' : 'still';
  return { mood, panicShare };
}

/** The gap before the next bleat after one at `mood` (panic: closer together the more sheep panic). */
export function bleatGap(mood: FlockMood, panicShare: number, rng: Rng, tune: Tune = TUNE): number {
  const g = rand(rng, tune.bleatMood[mood].gap);
  return mood === 'panic' ? g * (1 - 0.6 * panicShare) : g;
}

/** One bleat to play. */
export interface Bleat {
  sheep: AudioSheep;
  key: 'Sheep.BleatCalm' | 'Sheep.BleatAlarm' | 'Sheep.BleatFar';
  gainDb: number;
  /** playback rate: the sheep's own pitch. */
  rate: number;
  /** far recordings are already distant: half the distance treatment. */
  distScale: number;
}

/**
 * Bleat scheduling: the flock's mood sets how often; the sheep that are moving or pressed do
 * the bleating; the most worked-up sheep are the likeliest. `tick` runs every 0.1 s of play.
 */
export class BleatScheduler {
  readonly voices = new WeakMap<AudioSheep, { next: number; semi: number }>();
  flockMood: FlockMood = 'still';
  panicShare = 0;
  /** bleats playing now (the caller calls `ended()` as each finishes). */
  bleating = 0;
  /** bleats so far. */
  bleats = 0;
  /** audio clock (s) of the last bleat. */
  lastBleat = -9;
  nextGap = 12;

  constructor(
    private readonly rng: Rng,
    private readonly tune: Tune = TUNE,
  ) {}

  /**
   * `t` is the run's time (sim seconds), `now` the audio clock, `distOf` a point's distance share.
   * Returns the bleat to start now, or null.
   */
  tick(flock: readonly AudioSheep[], t: number, now: number, walk: number, distOf: (p: Pt) => number): Bleat | null {
    if (!flock.length) return null;
    const tune = this.tune;
    const rng = this.rng;
    const moods = flock.map((s) => moodOf(s, walk, tune));
    const prev = this.flockMood;
    const fm = flockMoodOf(moods, tune);
    this.flockMood = fm.mood;
    this.panicShare = fm.panicShare;
    const mood = tune.bleatMood[fm.mood];
    // the flock just got more worked up: the next bleat comes on the new mood's gap, not the old long one
    if (fm.mood !== prev) this.nextGap = Math.min(this.nextGap, rand(rng, mood.gap));
    const top = fm.mood === 'still' ? 0 : fm.mood === 'moving' ? 1 : fm.mood === 'pressed' ? 2 : 3;
    const ready: { s: AudioSheep; m: number }[] = [];
    flock.forEach((s, i) => {
      let sv = this.voices.get(s);
      if (!sv) {
        sv = { next: t + rng.range(0, 8), semi: rng.range(-2, 2) };
        this.voices.set(s, sv);
      }
      const m = moods[i]!;
      if (sv.next <= t && m >= Math.min(top, 1)) ready.push({ s, m });
    });
    const best = ready.length ? Math.max(...ready.map((r) => r.m)) : 0;
    const pool = ready.filter((r) => r.m >= best - 1);
    if (!pool.length || this.bleating >= mood.max || now - this.lastBleat <= this.nextGap) return null;
    const s = rng.pick(pool).s;
    return this.bleatFrom(s, fm.mood, t, now, walk, distOf);
  }

  private bleatFrom(s: AudioSheep, moodName: FlockMood, t: number, now: number, walk: number, distOf: (p: Pt) => number): Bleat {
    const tune = this.tune;
    const rng = this.rng;
    const mood = tune.bleatMood[moodName];
    const sv = this.voices.get(s)!;
    const mine = moodOf(s, walk, tune);
    let key: Bleat['key'] = 'Sheep.BleatCalm';
    let distScale = 1;
    if (mine >= 2 && rng.next() < mood.alarm) key = 'Sheep.BleatAlarm';
    else if (distOf(s.pos) > tune.farFrom) {
      key = 'Sheep.BleatFar';
      distScale = 0.5; // already distant: half the treatment
    }
    const gainDb = tune.bleatDb + mood.db + (moodName === 'panic' ? this.panicShare : 0) + rng.range(-2, 2);
    this.bleating++;
    this.bleats++;
    sv.next = t + rand(rng, mood.wait);
    this.lastBleat = now;
    this.nextGap = bleatGap(moodName, this.panicShare, rng, tune);
    return { sheep: s, key, gainDb, rate: Math.pow(2, sv.semi / 12), distScale };
  }

  /** A sheep the dog just rushed: a louder bleat now, a touch higher (scared), outside the mood's spacing. */
  startle(s: AudioSheep, now: number): Bleat {
    const semi = this.voices.get(s)?.semi ?? 0;
    this.bleating++;
    this.bleats++;
    this.lastBleat = now;
    const gainDb = this.tune.bleatDb + this.tune.startleDb + this.rng.range(-1, 1);
    return { sheep: s, key: 'Sheep.BleatAlarm', gainDb, rate: Math.pow(2, (semi + this.rng.range(0.5, 1.5)) / 12), distScale: 1 };
  }

  ended(): void {
    this.bleating = Math.max(0, this.bleating - 1);
  }
}

// ---- 3 the rustle of the flock moving -----------------------------------------------------------------

/** A sheep's movement for the rustle: its speed against walking pace (1 = walking), up to 1.6; 0 while not playing or down. */
export function moveOf(s: AudioSheep, walk: number, playing: boolean): number {
  if (!playing || s.down || s.through) return 0;
  return Math.min(1.6, Math.hypot(s.vel.x, s.vel.y) / walk);
}

/**
 * Which sheep rustle (Jason 2026-11-19: "each sheep gets its own sound"): the fastest movers, up
 * to `chewVoices`. A sheep with a voice keeps it while it is near the top and still moving, so
 * voices don't hop between sheep every tick. Returns the sheep to drop and to add.
 */
export function rustlePlan(
  current: ReadonlySet<AudioSheep>,
  flock: readonly AudioSheep[],
  walk: number,
  playing: boolean,
  tune: Tune = TUNE,
): { drop: AudioSheep[]; add: AudioSheep[]; top: number } {
  const movers = flock
    .map((sh) => ({ sh, m: moveOf(sh, walk, playing) }))
    .filter((r) => r.m >= tune.chewFrom)
    .sort((a, b) => b.m - a.m);
  const keep = new Set(movers.slice(0, tune.chewVoices + 3).map((r) => r.sh));
  const drop = [...current].filter((sh) => !keep.has(sh) || moveOf(sh, walk, playing) < tune.chewFrom * 0.7);
  const left = current.size - drop.length;
  const add: AudioSheep[] = [];
  for (const r of movers) {
    if (left + add.length >= tune.chewVoices) break;
    if (!current.has(r.sh)) add.push(r.sh);
  }
  return { drop, add, top: movers.length ? movers[0]!.m : 0 };
}

/** A rustling sheep's grain-player tempo (walking 1.5×, running up to about 2×, pitch kept), a shade apart per sheep (shade -1..1). */
export const chewTempo = (m: number, shade = 0): number => (0.8 + 0.7 * m) * (1 + 0.06 * shade);

/** Each sheep's fixed pitch shade, as a playback rate: ±60 cents. */
export const chewRate = (shade: number): number => Math.pow(2, (60 * shade) / 1200);

/** A rustling sheep's level, with `n` sheep rustling at once. */
export function chewGainDb(m: number, n: number, tune: Tune = TUNE): number {
  return tune.chewDb + 12 * Math.log10(Math.max(0.15, Math.min(m, 1.3))) - 4 * Math.log10(Math.max(1, n));
}

// ---- 3 panting -------------------------------------------------------------------------------------

/** How hard the dog has been working: rises within about a second of him running, falls over about five once he stops. */
export class PantEnvelope {
  work = 0;
  /** How fast he is running right now, smoothed over about half a second: the panting's speed. */
  pace = 0;
  /** One 0.1 s step at `run` (the dog's speed share of his top speed; 0 while not playing). */
  step(run: number): number {
    this.work += (run - this.work) * (run > this.work ? 0.1 / 0.8 : 0.1 / 5);
    this.pace += (run - this.pace) * (0.1 / 0.5);
    return this.work;
  }
  /** The panting's playback speed (pitch kept): faster the faster he runs. */
  tempo(tune: Tune = TUNE): number {
    return tune.pantSlow + (tune.pantFast - tune.pantSlow) * clamp01(this.pace);
  }
  gainDb(tune: Tune = TUNE): number {
    return this.work < 0.05 ? -120 : tune.pantDb + 20 * Math.log10(Math.min(1, this.work * 1.3));
  }
}

// ---- 3 the dog rushing sheep ----------------------------------------------------------------------

/**
 * A sheep the dog rushes: its speed jumps by `startleJump` (of walking pace) to `startleSpeed` or
 * more with the dog close. At most `startleMax` sheep per `startleGapSecs`; the caller gives them each a
 * louder, scared bleat.
 */
export class StartleWatch {
  private readonly was = new WeakMap<AudioSheep, number>();
  private quietUntil = -1;
  constructor(private readonly tune: Tune = TUNE) {}
  tick(sim: AudioSim, walk: number, playing: boolean): AudioSheep[] {
    const run = sim.run;
    const dog = sim.dog;
    if (!run || !dog || !playing) return [];
    const S = Math.min(sim.p.canvasW, sim.p.canvasH);
    const out: AudioSheep[] = [];
    for (const s of sim.sheep) {
      const m = Math.hypot(s.vel.x, s.vel.y) / walk;
      const before = this.was.get(s) ?? m;
      this.was.set(s, Math.min(before * 0.6 + m * 0.4, m)); // what it was doing a moment ago (drops at once, rises slowly)
      if (s.down || m - before < this.tune.startleJump || m < this.tune.startleSpeed) continue;
      if (Math.hypot(s.pos.x - dog.pos.x, s.pos.y - dog.pos.y) > this.tune.startleNear * S) continue;
      out.push(s);
    }
    if (!out.length || run.t < this.quietUntil) return [];
    this.quietUntil = run.t + this.tune.startleGapSecs;
    return out.slice(0, this.tune.startleMax);
  }
}

// ---- 2 mess-ups -----------------------------------------------------------------------------------

/** The dog bolting far out from the flock: true once he has been far and still heading away for `holdSecs`. */
export class DogWatch {
  private awayFor = 0;
  private lastDist = 0;
  private lastT = -1;

  constructor(private readonly tune: Tune = TUNE) {}

  tick(sim: AudioSim): boolean {
    const run = sim.run;
    if (!sim.dog || !run) return false;
    const t = run.t;
    const dt = t - this.lastT;
    this.lastT = t;
    if (!(dt > 0) || dt > 1 || run.finished || t < 3) {
      this.awayFor = 0; // paused, a new run, or over
      return false;
    }
    const d = sim.dog;
    if (d.command === 'that_ll_do' || d.command === 'lie_down' || !sim.hull || sim.hull.length === 0) {
      this.awayFor = 0;
      return false;
    }
    const dist = sim.distToHull(d.pos);
    const far = Math.max(this.tune.farMinPx, this.tune.farFrac * Math.min(sim.p.canvasW, sim.p.canvasH));
    this.awayFor = dist > far && dist > this.lastDist ? this.awayFor + dt : dist > far ? this.awayFor : 0;
    this.lastDist = dist;
    if (this.awayFor >= this.tune.holdSecs) {
      this.awayFor = 0;
      return true;
    }
    return false;
  }
}

/** A strike the shepherd blames on the dog: all of them but a mortar hit in Assault mode. */
export const strikeIsDogsFault = (reason: string, counted: boolean): boolean => counted && reason !== 'mortar';

/** Where swearing on / off is kept (localStorage in the browser). */
export interface PrefStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const SWEAR_PREF = 'sheep.swearing';

/** The swearing setting: on unless this browser saved "off". */
export class SwearSetting {
  on = true;
  constructor(private readonly store: PrefStore | null) {
    try {
      this.on = store?.getItem(SWEAR_PREF) !== 'off';
    } catch {
      /* private mode: default on */
    }
  }
  toggle(): boolean {
    this.on = !this.on;
    try {
      this.store?.setItem(SWEAR_PREF, this.on ? 'on' : 'off');
    } catch {
      /* not saved */
    }
    return this.on;
  }
  get label(): string {
    return this.on ? 'swearing: on' : 'swearing: off';
  }
}

/** What a mess-up makes heard: always a whine; a swear line unless swearing is off; nothing inside the cooldown. */
export class MessUps {
  private quietUntil = 0;
  private lastMess: string | null = null;

  constructor(
    private readonly rng: Rng,
    private readonly swearing: SwearSetting,
    private readonly tune: Tune = TUNE,
  ) {}

  /** A mess-up at run time `t`: null inside the cooldown. */
  messUp(t: number): { whine: true; swear: string | null } | null {
    if (t < this.quietUntil) return null;
    this.quietUntil = t + this.tune.cooldownSecs;
    if (!this.swearing.on) return { whine: true, swear: null };
    let pick: string;
    do pick = this.rng.pick(MESS_UP);
    while (pick === this.lastMess && MESS_UP.length > 1);
    this.lastMess = pick;
    return { whine: true, swear: pick };
  }
}

// ---- 2 slips -----------------------------------------------------------------------------------------

/** What the slip watch reads of the sim (read only). */
export type SlipSim = Pick<AudioSim, 'run' | 'sheep' | 'p' | 'sideObjectives'>;

/**
 * The player not quite getting it right (Jason 2026-11-19): only the moment a slip starts counts,
 * not how long it lasts. Returns why, or null: the flock split (after 2 s whole), a sheep strayed
 * from the main group, a sheep pushed hard (none were), a bonus goal lost.
 */
export class SlipWatch {
  private splitT = 0;
  private wasSplit = false;
  private splitEnd = 0;
  private strays = 0;
  private pressed = 0;
  private lost = 0;
  private lastT = -1;
  constructor(private readonly tune: Tune = TUNE) {}
  tick(sim: SlipSim): string[] {
    const run = sim.run;
    if (!run) return [];
    const t = run.t;
    if (t < this.lastT) {
      // a new run
      this.splitT = 0;
      this.wasSplit = false;
      this.splitEnd = 0;
      this.strays = 0;
      this.pressed = 0;
      this.lost = 0;
    }
    this.lastT = t;
    if (run.finished) return [];
    const why: string[] = [];
    const split = run.split ?? 0;
    const splitting = split > this.splitT;
    this.splitT = split;
    if (splitting && !this.wasSplit && t - this.splitEnd > 2) why.push('flock split');
    if (!splitting && this.wasSplit) this.splitEnd = t;
    this.wasSplit = splitting;
    let strays = 0;
    let pressed = 0;
    for (const s of sim.sheep) {
      if (s.down || s.through) continue;
      if ((s.stragTime ?? 0) > (sim.p.T_straggle ?? 3)) strays++;
      if (!s.panic && s.stress > this.tune.slipStress) pressed++;
    }
    if (strays > this.strays) why.push('a sheep strayed');
    if (pressed > 0 && this.pressed === 0) why.push('a sheep pushed hard');
    this.strays = strays;
    this.pressed = pressed;
    const lost = (sim.sideObjectives ?? []).filter((o) => o.state === 'lost').length;
    if (lost > this.lost) why.push('goal lost');
    this.lost = lost;
    return why;
  }
}

/** What a slip makes heard: maybe a short mutter (swearing on, outside its gap and the mess-ups' cooldown), maybe a whine. */
export class Slips {
  private swearUntil = 0;
  private whineUntil = 0;
  private last: string | null = null;
  constructor(
    private readonly rng: Rng,
    private readonly swearing: SwearSetting,
    private readonly tune: Tune = TUNE,
  ) {}
  /** A big mess-up just happened at `t`: no slip mutter right after it. */
  heldOff(t: number): void {
    this.swearUntil = Math.max(this.swearUntil, t + this.tune.slipGapSecs);
    this.whineUntil = Math.max(this.whineUntil, t + this.tune.slipWhineGapSecs);
  }
  slip(t: number, speaking: boolean): { swear: string | null; whine: boolean } {
    const tune = this.tune;
    let whine = false;
    let swear: string | null = null;
    if (t < tune.slipFromSecs) return { swear, whine };
    if (t >= this.whineUntil && this.rng.next() < tune.slipWhineChance) {
      whine = true;
      this.whineUntil = t + tune.slipWhineGapSecs;
    }
    if (this.swearing.on && !speaking && t >= this.swearUntil && this.rng.next() < tune.slipChance) {
      let pick: string;
      do pick = this.rng.pick(SLIP);
      while (pick === this.last && SLIP.length > 1);
      this.last = pick;
      swear = pick;
      this.swearUntil = t + tune.slipGapSecs;
    }
    return { swear, whine };
  }
}
