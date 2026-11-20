import { describe, expect, it } from 'vitest';
import { Rng } from '../../core/rng';
import { grainStep, HOP } from './grain';
import {
  BleatScheduler,
  bleatGap,
  chewGainDb,
  chewRate,
  chewTempo,
  commandKey,
  cutoff,
  distDb,
  distShare,
  DogWatch,
  FILES,
  flockMoodOf,
  MESS_UP,
  MessUps,
  moodOf,
  PantEnvelope,
  panOf,
  placement,
  rustlePlan,
  SLIP,
  Slips,
  SlipWatch,
  StartleWatch,
  strikeIsDogsFault,
  SWEAR_PREF,
  SwearSetting,
  TakePicker,
  TUNE,
  type AudioSheep,
  type AudioSim,
  type PrefStore,
} from './rules';

const sheep = (o: Partial<AudioSheep> & { speed?: number; x?: number } = {}): AudioSheep => ({
  pos: { x: o.x ?? 0, y: 0 },
  vel: { x: o.speed ?? 0, y: 0 },
  stress: o.stress ?? 0,
  panic: o.panic,
  down: o.down,
});

const memStore = (init: Record<string, string> = {}): PrefStore & { data: Record<string, string> } => ({
  data: { ...init },
  getItem(k) {
    return this.data[k] ?? null;
  },
  setItem(k, v) {
    this.data[k] = v;
  },
});

const simWith = (o: Partial<AudioSim> = {}): AudioSim => ({
  p: { canvasW: 1120, canvasH: 720, walkSpeed: 60, dogVMax: 110 },
  run: { t: 10, finished: false },
  sheep: [],
  dog: { pos: { x: 0, y: 0 }, vel: { x: 0, y: 0 }, command: 'walk_on' },
  hull: [{ x: 0, y: 0 }],
  distToHull: () => 0,
  ...o,
});

describe('files and lines', () => {
  it('names every file by its Weld key, as the prototype does', () => {
    expect(FILES['Shepherd.Command.ComeBy']).toEqual(['shepherd/Command.ComeBy.mp3']);
    expect(FILES['Shepherd.MessUp.WhereIsHeGoing']).toHaveLength(2);
    expect(FILES['Sheep.BleatFar']).toHaveLength(11);
    expect(FILES['Sheep.BleatCalm-1']).toBeUndefined();
    expect(FILES['Sheep.BleatCalm']![0]).toBe('sfx/Sheep.BleatCalm-1.mp3');
    expect(FILES['Pasture.Bed']).toEqual(['sfx/Pasture.Bed-1.mp3']);
    expect(MESS_UP).toHaveLength(6);
    expect(MESS_UP.every((k) => FILES[k])).toBe(true);
    expect(FILES['Shepherd.MessUp.KillThatDog']).toBeUndefined(); // the old voice's lines are gone
    expect(SLIP.every((k) => FILES[k])).toBe(true);
  });

  it('maps the pad words to the shepherd line, and nothing for words he has no line for', () => {
    expect(commandKey('COME BY')).toBe('Shepherd.Command.ComeBy');
    expect(commandKey("THAT'LL DO")).toBe('Shepherd.Command.ThatllDo');
    expect(commandKey('SHOVE')).toBe('Shepherd.Command.Shove');
    expect(commandKey('BATTLE STATIONS')).toBeNull();
    expect(commandKey('HEEL NIP')).toBeNull();
  });

  it('never picks the same take twice in a row when there are two or more', () => {
    const p = new TakePicker();
    const rng = new Rng(3);
    let last = -1;
    for (let i = 0; i < 200; i++) {
      const k = p.pick('k', 3, rng);
      expect(k).not.toBe(last);
      last = k;
    }
    expect(new TakePicker().pick('one', 1, rng)).toBe(0);
  });
});

describe('placement: pan from screen side, distance falloff', () => {
  it('pans with the screen side, up to panWidth at the edge, clamped off screen', () => {
    expect(panOf(0)).toBe(0);
    expect(panOf(1)).toBeCloseTo(TUNE.panWidth);
    expect(panOf(-0.5)).toBeCloseTo(-0.5 * TUNE.panWidth);
    expect(panOf(3)).toBeCloseTo(TUNE.panWidth);
    expect(panOf(Number.NaN)).toBe(0);
  });

  it('makes far sounds quieter, duller and wetter; unpositioned sounds sit centre and dry', () => {
    expect(distDb(0)).toBeCloseTo(0);
    expect(distDb(1)).toBeCloseTo(-18.06, 1);
    expect(cutoff(0)).toBe(18000);
    expect(cutoff(1)).toBeCloseTo(1800);
    const near = placement(0, 0, 0.4);
    const far = placement(0, 1, 0.4);
    expect(far.gain).toBeLessThan(near.gain);
    expect(far.cutoff).toBeLessThan(near.cutoff);
    expect(far.wet).toBeGreaterThan(near.wet);
    expect(near.pan).toBeCloseTo(0.4 * TUNE.panWidth);
    expect(placement(-6, null, null)).toEqual({ gain: Math.pow(10, -6 / 20), cutoff: 20000, wet: 0.02, pan: 0 });
  });

  it('measures distance from the camera in field short sides (near3d .. near3d + span3d)', () => {
    const sim = simWith();
    const S = 720;
    expect(distShare(sim, { x: 0, y: 0 }, TUNE.near3d * S)).toBe(0);
    expect(distShare(sim, { x: 0, y: 0 }, (TUNE.near3d + TUNE.span3d / 2) * S)).toBeCloseTo(0.5);
    expect(distShare(sim, { x: 0, y: 0 }, 99999)).toBe(1);
    // no camera: from the dog (the 2D page's rule)
    expect(distShare(sim, { x: TUNE.span2d * S, y: 0 }, null)).toBeCloseTo(1);
  });
});

describe('bleats by flock state', () => {
  it("reads each sheep's mood: panic > pressed > moving > standing", () => {
    expect(moodOf(sheep({ panic: 1 }), 60)).toBe(3);
    expect(moodOf(sheep({ stress: 0.31 }), 60)).toBe(2);
    expect(moodOf(sheep({ speed: 30 }), 60)).toBe(1); // above 0.45 × 60 = 27
    expect(moodOf(sheep({ speed: 20 }), 60)).toBe(0);
  });

  it('sets the flock mood from its sheep', () => {
    expect(flockMoodOf([0, 0, 0, 0, 0, 0, 0, 0, 0, 0]).mood).toBe('still');
    expect(flockMoodOf([1, 0, 0, 0, 0, 0, 0, 0, 0, 0]).mood).toBe('still'); // 10 % is not more than 10 %
    expect(flockMoodOf([1, 1, 0, 0, 0, 0, 0, 0, 0, 0]).mood).toBe('moving');
    expect(flockMoodOf([2, 0, 0, 0]).mood).toBe('moving'); // one pressed sheep is moving
    expect(flockMoodOf([2, 2, 0, 0]).mood).toBe('pressed');
    const p = flockMoodOf([3, 0, 0, 0]);
    expect(p.mood).toBe('panic');
    expect(p.panicShare).toBe(0.25);
  });

  it('spaces bleats by mood: 30-70 s still, 4-10 moving, 1.5-3.5 pressed, down to 0.4 s panicking', () => {
    const rng = new Rng(9);
    for (let i = 0; i < 100; i++) {
      const s = bleatGap('still', 0, rng);
      expect(s).toBeGreaterThanOrEqual(30);
      expect(s).toBeLessThan(70);
      const m = bleatGap('moving', 0, rng);
      expect(m).toBeGreaterThanOrEqual(4);
      expect(m).toBeLessThan(10);
      const pr = bleatGap('pressed', 0, rng);
      expect(pr).toBeGreaterThanOrEqual(1.5);
      expect(pr).toBeLessThan(3.5);
      const pa = bleatGap('panic', 1, rng);
      expect(pa).toBeGreaterThanOrEqual(0.4 * 0.4);
      expect(pa).toBeLessThan(1.2 * 0.4); // all panicking: 60 % closer
    }
  });

  /** Bleats in `secs` of a flock held in one state (0.1 s ticks). */
  function bleatsIn(flock: AudioSheep[], secs: number, dist = 0): { n: number; keys: Set<string>; maxAtOnce: number; sch: BleatScheduler } {
    const sch = new BleatScheduler(new Rng(1));
    const keys = new Set<string>();
    let n = 0;
    let maxAtOnce = 0;
    const ending: number[] = [];
    for (let i = 0; i <= secs * 10; i++) {
      const t = i / 10;
      while (ending.length && ending[0]! <= t) {
        ending.shift();
        sch.ended();
      }
      const b = sch.tick(flock, t, t, 60, () => dist);
      if (b) {
        n++;
        keys.add(b.key);
        ending.push(t + 1); // each bleat lasts a second
        ending.sort((a, c) => a - c);
      }
      maxAtOnce = Math.max(maxAtOnce, sch.bleating);
    }
    return { n, keys, maxAtOnce, sch };
  }

  it('next to none while the flock stands, more as it moves, more pressed, most panicking', () => {
    const still = bleatsIn(Array.from({ length: 10 }, () => sheep()), 300);
    const moving = bleatsIn(Array.from({ length: 10 }, () => sheep({ speed: 40 })), 300);
    const pressed = bleatsIn(Array.from({ length: 10 }, () => sheep({ stress: 0.5 })), 300);
    const panic = bleatsIn(Array.from({ length: 10 }, () => sheep({ panic: 1 })), 300);
    // standing: one every 30-70 s (the first after the initial 12 s gap)
    expect(still.n).toBeGreaterThanOrEqual(4);
    expect(still.n).toBeLessThanOrEqual(10);
    expect(moving.n).toBeGreaterThan(15);
    expect(pressed.n).toBeGreaterThan(moving.n);
    expect(panic.n).toBeGreaterThan(pressed.n);
    expect(panic.maxAtOnce).toBeLessThanOrEqual(3);
    expect(panic.maxAtOnce).toBeGreaterThan(1);
    expect(moving.maxAtOnce).toBeLessThanOrEqual(2);
    expect(moving.keys).toEqual(new Set(['Sheep.BleatCalm']));
    expect(panic.keys.has('Sheep.BleatAlarm')).toBe(true);
    expect(panic.sch.flockMood).toBe('panic');
  });

  it('gives far sheep the far-field bleats with half the distance treatment, and each sheep its own pitch', () => {
    const flock = Array.from({ length: 6 }, () => sheep({ speed: 40 }));
    const sch = new BleatScheduler(new Rng(5));
    const rates = new Map<AudioSheep, number>();
    for (let i = 0; i < 3000; i++) {
      const b = sch.tick(flock, i / 10, i / 10, 60, () => 0.9);
      if (b) {
        expect(b.key).toBe('Sheep.BleatFar');
        expect(b.distScale).toBe(0.5);
        expect(b.rate).toBeGreaterThanOrEqual(Math.pow(2, -2 / 12));
        expect(b.rate).toBeLessThanOrEqual(Math.pow(2, 2 / 12));
        if (rates.has(b.sheep)) expect(b.rate).toBe(rates.get(b.sheep));
        rates.set(b.sheep, b.rate);
        sch.ended();
      }
    }
    expect(rates.size).toBeGreaterThan(1);
  });
});

describe('the rustle of the flock moving', () => {
  it('gives the fastest moving sheep a voice each, up to ten; standing sheep none; paused: none', () => {
    const flock = [
      ...Array.from({ length: 6 }, (_, i) => sheep({ x: i, speed: 0 })),
      ...Array.from({ length: 14 }, (_, i) => sheep({ x: 100 + i, speed: 20 + i * 5 })),
    ];
    const p = rustlePlan(new Set(), flock, 60, true);
    expect(p.add).toHaveLength(TUNE.chewVoices);
    expect(p.add.every((s) => s.vel.x > 0)).toBe(true);
    expect(p.add[0]!.vel.x).toBe(85); // fastest first
    expect(p.drop).toHaveLength(0);
    expect(rustlePlan(new Set(p.add), flock, 60, false).drop).toHaveLength(TUNE.chewVoices); // paused: all stop
  });

  it('keeps a sheep its voice while it is near the top and still moving, so voices do not hop', () => {
    const flock = Array.from({ length: 14 }, (_, i) => sheep({ x: i, speed: 20 + i * 5 }));
    const p = rustlePlan(new Set(), flock, 60, true);
    const cur = new Set(p.add);
    const next = rustlePlan(cur, flock, 60, true);
    expect(next.drop).toHaveLength(0);
    expect(next.add).toHaveLength(0);
    flock[13]!.vel.x = 0; // the fastest stops
    const after = rustlePlan(cur, flock, 60, true);
    expect(after.drop).toEqual([flock[13]]);
    expect(after.add).toHaveLength(1);
  });

  it('rustles faster as a sheep moves faster, each a shade apart, quieter each when many rustle', () => {
    expect(chewTempo(1)).toBeCloseTo(1.5);
    expect(chewTempo(1, 1)).toBeGreaterThan(chewTempo(1, -1));
    expect(chewRate(0)).toBe(1);
    expect(chewRate(1)).toBeCloseTo(Math.pow(2, 60 / 1200));
    expect(chewGainDb(1, 1)).toBeCloseTo(TUNE.chewDb);
    expect(chewGainDb(0.5, 2)).toBeLessThan(chewGainDb(1, 2));
    expect(chewGainDb(1, 10)).toBeLessThan(chewGainDb(1, 1));
  });

  it('steps through the recording at the tempo, wrapping before the end', () => {
    expect(grainStep(1, 1, 10)).toBeCloseTo(1 + HOP);
    expect(grainStep(1, 2, 10)).toBeCloseTo(1 + 2 * HOP);
    expect(grainStep(9.87, 1, 10)).toBeLessThan(0.1);
  });
});

describe('panting envelope', () => {
  it('comes in within about a second of running and goes out over about five once he stops', () => {
    const e = new PantEnvelope();
    expect(e.gainDb()).toBe(-120);
    for (let i = 0; i < 10; i++) e.step(1); // 1 s running flat out
    expect(e.work).toBeGreaterThan(0.7);
    expect(e.gainDb()).toBeGreaterThan(-1); // near full level
    for (let i = 0; i < 10; i++) e.step(0);
    expect(e.work).toBeGreaterThan(0.6); // still panting a second after he stops
    for (let i = 0; i < 140; i++) e.step(0);
    expect(e.work).toBeLessThan(0.05);
    expect(e.gainDb()).toBe(-120);
  });

  it('pants faster the faster he runs, following within about half a second', () => {
    const e = new PantEnvelope();
    expect(e.tempo()).toBeCloseTo(TUNE.pantSlow);
    for (let i = 0; i < 10; i++) e.step(1);
    expect(e.tempo()).toBeGreaterThan(1.4);
    for (let i = 0; i < 10; i++) e.step(0.2);
    expect(e.tempo()).toBeLessThan(1);
  });
});

describe('the dog rushing sheep', () => {
  const field = (sh: AudioSheep[], dogAt = { x: 0, y: 0 }, t = 1): AudioSim =>
    ({ p: { canvasW: 1000, canvasH: 600 }, run: { t }, sheep: sh, dog: { pos: dogAt, vel: { x: 0, y: 0 }, command: '' }, hull: [], distToHull: () => 0 }) as AudioSim;

  it('a near sheep jumping from an amble to walking pace startles; a far one or one already going does not', () => {
    const w = new StartleWatch();
    const near = sheep({ x: 40, speed: 15 });
    const far = sheep({ x: 400, speed: 20 });
    const running = sheep({ x: 30, speed: 55 });
    expect(w.tick(field([near, far, running]), 60, true)).toEqual([]);
    near.vel.x = 50;
    far.vel.x = 50;
    running.vel.x = 60;
    expect(w.tick(field([near, far, running], undefined, 1.1), 60, true)).toEqual([near]);
  });

  it('startles at most two sheep, then not again for the gap', () => {
    const w = new StartleWatch();
    const flock = Array.from({ length: 5 }, (_, i) => sheep({ x: 20 + i, speed: 5 }));
    w.tick(field(flock), 60, true);
    flock.forEach((s) => (s.vel.x = 55));
    expect(w.tick(field(flock, undefined, 1.1), 60, true)).toHaveLength(TUNE.startleMax);
    flock.forEach((s) => (s.vel.x = 5));
    w.tick(field(flock, undefined, 1.2), 60, true);
    w.tick(field(flock, undefined, 1.3), 60, true);
    flock.forEach((s) => (s.vel.x = 55));
    expect(w.tick(field(flock, undefined, 1.4), 60, true)).toEqual([]); // inside the gap
    expect(w.tick(field(flock, undefined, 1.5), 60, false)).toEqual([]); // paused
  });
});

describe('slips', () => {
  const sim = (o: { t: number; split?: number; sheep?: AudioSheep[]; lost?: number }) => ({
    run: { t: o.t, split: o.split ?? 0 },
    sheep: o.sheep ?? [],
    p: { canvasW: 1000, canvasH: 600, T_straggle: 3 },
    sideObjectives: Array.from({ length: o.lost ?? 0 }, () => ({ state: 'lost' })),
  });

  it('notices the moment a slip starts: a split, a stray, a sheep pushed hard, a goal lost', () => {
    const w = new SlipWatch();
    const a = sheep({});
    expect(w.tick(sim({ t: 10, sheep: [a] }))).toEqual([]);
    expect(w.tick(sim({ t: 10.1, split: 0.1, sheep: [a] }))).toEqual(['flock split']);
    expect(w.tick(sim({ t: 10.2, split: 0.2, sheep: [a] }))).toEqual([]); // still split: once
    a.stragTime = 4;
    expect(w.tick(sim({ t: 10.3, split: 0.2, sheep: [a] }))).toEqual(['a sheep strayed']);
    a.stress = 0.8;
    expect(w.tick(sim({ t: 10.4, split: 0.2, sheep: [a] }))).toEqual(['a sheep pushed hard']);
    expect(w.tick(sim({ t: 10.5, split: 0.2, sheep: [a], lost: 1 }))).toEqual(['goal lost']);
    expect(w.tick(sim({ t: 10.6, split: 0.2, sheep: [a], lost: 1 }))).toEqual([]);
  });

  it('mutters now and then (not early, not while he speaks, at most one per gap), whines now and then', () => {
    const store = new Map<string, string>();
    const sw = new SwearSetting({ getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v) });
    const s = new Slips(new Rng(3), sw);
    expect(s.slip(2, false)).toEqual({ swear: null, whine: false }); // the run just started
    let swears = 0;
    let whines = 0;
    for (let t = 10; t < 210; t += 1) {
      const h = s.slip(t, false);
      if (h.swear) swears++;
      if (h.whine) whines++;
    }
    expect(swears).toBeGreaterThan(2);
    expect(swears).toBeLessThanOrEqual(200 / TUNE.slipGapSecs + 1);
    expect(whines).toBeGreaterThan(4);
    expect(whines).toBeLessThanOrEqual(200 / TUNE.slipWhineGapSecs + 1);
    s.heldOff(300);
    for (let t = 300; t < 300 + TUNE.slipWhineGapSecs; t += 1) expect(s.slip(t, false)).toEqual({ swear: null, whine: false });
    sw.toggle(); // off: whines only
    for (let t = 400; t < 600; t += 1) expect(s.slip(t, false).swear).toBeNull();
  });
});

describe('mess-ups and swearing', () => {
  it('saves the swearing toggle in the browser; on by default', () => {
    const store = memStore();
    const s = new SwearSetting(store);
    expect(s.on).toBe(true);
    expect(s.label).toBe('swearing: on');
    s.toggle();
    expect(store.data[SWEAR_PREF]).toBe('off');
    expect(new SwearSetting(store).on).toBe(false);
    expect(new SwearSetting(null).on).toBe(true);
    const broken: PrefStore = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    const b = new SwearSetting(broken);
    expect(b.on).toBe(true);
    expect(b.toggle()).toBe(false);
  });

  it('swears (never the same line twice running) and whines, then keeps quiet for the cooldown; off: whine only', () => {
    const sw = new SwearSetting(memStore());
    const m = new MessUps(new Rng(2), sw);
    const a = m.messUp(5)!;
    expect(a.whine).toBe(true);
    expect(MESS_UP).toContain(a.swear);
    expect(m.messUp(5 + TUNE.cooldownSecs - 0.1)).toBeNull();
    const b = m.messUp(5 + TUNE.cooldownSecs)!;
    expect(b.swear).not.toBe(a.swear);
    sw.toggle();
    expect(m.messUp(100)).toEqual({ whine: true, swear: null });
  });

  it('blames the dog for counted strikes but not for a mortar hit', () => {
    expect(strikeIsDogsFault('injury', true)).toBe(true);
    expect(strikeIsDogsFault('panic', true)).toBe(true);
    expect(strikeIsDogsFault('slam', true)).toBe(true);
    expect(strikeIsDogsFault('mortar', true)).toBe(false);
    expect(strikeIsDogsFault('injury', false)).toBe(false);
  });

  it('notices the dog bolting far out from the flock and still heading away for a second', () => {
    let dist = 100;
    const run = { t: 5, finished: false };
    const sim = simWith({ run, distToHull: () => dist });
    const w = new DogWatch();
    const far = Math.max(TUNE.farMinPx, TUNE.farFrac * 720);
    const ticks: boolean[] = [];
    for (let i = 0; i < 30; i++) {
      run.t += 0.1;
      dist = far + 10 + i * 5; // out and still going
      ticks.push(w.tick(sim));
    }
    expect(ticks.filter(Boolean).length).toBeGreaterThanOrEqual(1);
    expect(ticks.indexOf(true)).toBeGreaterThanOrEqual(9); // needs about holdSecs of it
    // called back (that'll do): not a mess-up
    const w2 = new DogWatch();
    sim.dog!.command = 'that_ll_do';
    let any = false;
    for (let i = 0; i < 30; i++) {
      run.t += 0.1;
      dist += 5;
      any ||= w2.tick(sim);
    }
    expect(any).toBe(false);
  });
});

describe('inBuild: only Weld audio files the build contains', () => {
  it('filters by the build list, and passes everything when the list is unknown', async () => {
    const { inBuild } = await import('./backend');
    const built = new Set(['audio/Dog/Bark/00']);
    expect(inBuild('audio/Dog/Bark/00', built)).toBe(true);
    expect(inBuild('audio/Dog/Bark/00.webm', built)).toBe(true);
    expect(inBuild('audio/Shepherd/Command/ComeBy/00', built)).toBe(false);
    expect(inBuild('audio/Shepherd/Command/ComeBy/00', null)).toBe(true);
  });
});
