import { describe, expect, it } from 'vitest';
import { Rng } from '../core/rng';
import { whyNotRecorded } from '../game/recording';
import { Session } from '../game/session';
import { replayFingerprint, replayRun } from '../game/runlog';
import { CORGI_AIM_OFF, CORGI_COMMANDS, CORGI_PARAMS, CORGI_RUN_MAX, CORGI_RUN_MIN, CORGI_TO_SHEEP, CORGI_TURN_MAX, eggIgnores, eggRuns, PUG_PARAMS } from './eggs';

describe('the easter eggs', () => {
  it('no command means anything to the dog, but the recall and the special buttons', () => {
    for (const cmd of CORGI_COMMANDS) expect(eggIgnores(cmd)).toBe(true);
    for (const cmd of ['that_ll_do', 'battle_stations', 'heel_nip']) expect(eggIgnores(cmd)).toBe(false);
  });

  it('his runs bend either hand and last a time of their own, the same from the same seed', () => {
    const rng = new Rng(7);
    const ways = new Set<number>();
    const hands = new Set<number>();
    let short = Infinity;
    let long = 0;
    for (let i = 0; i < 400; i++) {
      const r = eggRuns(rng, { x: 0, y: 0 }, []); // no sheep: any way at all
      expect(r.angle).toBeGreaterThanOrEqual(0);
      expect(r.angle).toBeLessThan(2 * Math.PI);
      expect(Math.abs(r.turn)).toBeLessThanOrEqual(CORGI_TURN_MAX);
      expect(r.time).toBeGreaterThanOrEqual(CORGI_RUN_MIN);
      expect(r.time).toBeLessThanOrEqual(CORGI_RUN_MAX);
      ways.add(Math.floor((r.angle / (2 * Math.PI)) * 8));
      hands.add(Math.sign(r.turn));
      short = Math.min(short, r.time);
      long = Math.max(long, r.time);
    }
    expect(ways.size).toBe(8);
    expect(hands.has(1) && hands.has(-1)).toBe(true);
    expect(long - short).toBeGreaterThan((CORGI_RUN_MAX - CORGI_RUN_MIN) * 0.8);
    const draw = (seed: number) => {
      const r = new Rng(seed);
      return Array.from({ length: 20 }, () => eggRuns(r, { x: 0, y: 0 }, [{ x: 50, y: 20 }]));
    };
    expect(draw(5)).toEqual(draw(5));
  });

  it('more often than not he sets off toward a sheep, but not always', () => {
    const rng = new Rng(9);
    const n = 4000;
    const sheep = [{ x: 300, y: 0 }]; // due east of him
    let at = 0;
    let away = 0;
    for (let i = 0; i < n; i++) {
      const a = eggRuns(rng, { x: 0, y: 0 }, sheep).angle;
      const offHer = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
      if (offHer <= CORGI_AIM_OFF) at++;
      if (offHer > Math.PI / 2) away++;
    }
    // the runs meant for her, and the few of the others that happen to point her way
    expect(at / n).toBeCloseTo(CORGI_TO_SHEEP + ((1 - CORGI_TO_SHEEP) * CORGI_AIM_OFF) / Math.PI, 1);
    expect(away / n).toBeGreaterThan(0.1); // not always
    // of several sheep, any one
    const two = [{ x: 300, y: 0 }, { x: -300, y: 0 }];
    let east = 0;
    let west = 0;
    for (let i = 0; i < 400; i++) {
      if (Math.cos(eggRuns(rng, { x: 0, y: 0 }, two).angle) > 0) east++;
      else west++;
    }
    expect(east).toBeGreaterThan(120);
    expect(west).toBeGreaterThan(120);
  });

  it('no number of strikes ends a corgi game', () => {
    const s = new Session('pasture', 11, true);
    Object.assign(s.params, CORGI_PARAMS);
    s.respawn();
    const sim = s.sim as unknown as { strike(reason: string, x: number, y: number): void; run: { strikes: number; bust: boolean; finished: boolean } };
    for (let i = 0; i < 6; i++) {
      sim.strike('panic', 0, 0);
      s.runTicks(300); // past the cooldown between strikes
    }
    expect(sim.run.strikes).toBeGreaterThan(3);
    expect(sim.run.bust).toBe(false);
    expect(sim.run.finished).toBe(false);
  });

  it('a corgi running right into the sheep panics more of them than a collie doing the same', () => {
    /** The sheep that panicked at some moment of a run-off straight at the nearest sheep, from 150 px off her. */
    const panicked = (corgi: boolean): number => {
      const s = new Session('pasture', 11, true);
      if (corgi) {
        Object.assign(s.params, CORGI_PARAMS);
        s.respawn();
      }
      s.runTicks(60);
      const sim = s.sim as unknown as { dog: { pos: { x: number; y: number } }; sheep: { pos: { x: number; y: number }; panic: boolean }[] };
      const her = sim.sheep[0]!.pos;
      sim.dog.pos = { x: her.x - 150, y: her.y };
      const seen = new Set<number>();
      s.runOff(0, 0, 2);
      for (let t = 0; t < 120; t++) {
        s.runTicks(1);
        sim.sheep.forEach((a, i) => a.panic && seen.add(i));
      }
      return seen.size;
    };
    const corgi = panicked(true);
    expect(corgi).toBeGreaterThan(0);
    expect(corgi).toBeGreaterThan(panicked(false));
  });

  it('a run with a turn is an arc that lasts its own time', () => {
    const s = new Session('pasture', 11, true);
    const dog = s.sim.dog as { pos: { x: number; y: number }; runOff: { a: number } | null };
    s.issue('lie_down');
    s.runTicks(120);
    const from = { ...dog.pos };
    s.runOff(-Math.PI / 2, 2, 0.5); // up the field, bending round, for half a second
    s.runTicks(24);
    expect(dog.runOff).not.toBeNull();
    expect(dog.runOff!.a).toBeCloseTo(-Math.PI / 2 + 2 * 0.4, 5); // his heading has come round
    expect(Math.hypot(dog.pos.x - from.x, dog.pos.y - from.y)).toBeGreaterThan(20);
    s.runTicks(12);
    expect(dog.runOff).toBeNull(); // 0.6 s: it is over
  });

  it('is a game on changed settings: not kept, captured or counted', () => {
    const s = new Session('pasture', 11, true);
    Object.assign(s.params, CORGI_PARAMS);
    s.respawn();
    expect(s.runLog().tuned).toBe(true);
    expect(whyNotRecorded(s.runLog())).not.toBeNull();
  });

  it('a run-off takes him flat out the way it points, then his command has him again, and the game replays', () => {
    const s = new Session('pasture', 11, true);
    const d = () => ({ ...(s.sim.dog as { pos: { x: number; y: number } }).pos });
    s.issue('lie_down');
    s.runTicks(120);
    const from = d();
    s.runOff(-Math.PI / 2); // up the field
    s.runTicks(60);
    const mid = d();
    expect(from.y - mid.y).toBeGreaterThan(90); // a second at 110 px/s
    expect((s.sim.dog as { command: string }).command).toBe('lie_down');
    s.runTicks(240);
    expect((s.sim.dog as { runOff: unknown }).runOff).toBeNull();
    s.finishRun();
    const replay = replayRun(s.lastRun!.log);
    expect(replay.ok && replay.matches).toBe(true);
    expect(replay.ok && replayFingerprint(replay)).toBe(s.lastRun!.fingerprint);
  });
});

describe('pug mode', () => {
  const at = (s: Session) => ({ ...(s.sim.dog as { pos: { x: number; y: number } }).pos });

  /** A pug's game of Pasture: the dog is sent running about, or (`worked` false) never leaves the handler's feet. `far`: the furthest he got from where he began. */
  function pug(worked: boolean): { s: Session; far: number } {
    const s = new Session('pasture', 11, true);
    Object.assign(s.params, PUG_PARAMS);
    s.respawn();
    const home = at(s);
    let far = 0;
    for (const angle of [0.5, 2, 3.5, 5]) {
      if (worked) s.runOff(angle);
      for (let i = 0; i < 6; i++) {
        s.runTicks(50);
        far = Math.max(far, Math.hypot(at(s).x - home.x, at(s).y - home.y));
      }
    }
    return { s, far };
  }
  const sheepOf = (s: Session) => (s.sim.sheep as { pos: { x: number; y: number } }[]).map((a) => [a.pos.x, a.pos.y]);

  it('the sheep go on exactly as if the dog were not there', () => {
    const worked = pug(true);
    const idle = pug(false);
    expect(worked.far).toBeGreaterThan(50); // he did run about
    expect(idle.far).toBeLessThan(5);
    expect(sheepOf(worked.s)).toEqual(sheepOf(idle.s));
  });

  it('is a game on changed settings: not kept, captured or counted', () => {
    const { s } = pug(true);
    expect(s.runLog().tuned).toBe(true);
    expect(whyNotRecorded(s.runLog())).not.toBeNull();
  });
});
