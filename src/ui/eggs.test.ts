import { describe, expect, it } from 'vitest';
import { Rng } from '../core/rng';
import { whyNotRecorded } from '../game/recording';
import { Session } from '../game/session';
import { replayFingerprint, replayRun } from '../game/runlog';
import { CORGI_COMMANDS, CORGI_OTHER, CORGI_RIGHT, CORGI_RUNS, corgiHears, PUG_PARAMS, pugHears } from './eggs';

describe('corgi mode', () => {
  it('does it three times in ten, another command twice, runs off twice, and three times does nothing', () => {
    const rng = new Rng(7);
    const n = 8000;
    const count = { right: 0, other: 0, run: 0, nothing: 0 };
    const heard = new Set<string>();
    for (let i = 0; i < n; i++) {
      const a = corgiHears('come_by', rng);
      if (a.does === 'cmd') {
        expect(CORGI_COMMANDS).toContain(a.cmd);
        heard.add(a.cmd);
        count[a.cmd === 'come_by' ? 'right' : 'other']++;
      } else if (a.does === 'run') {
        expect(a.angle).toBeGreaterThanOrEqual(0);
        expect(a.angle).toBeLessThan(2 * Math.PI);
        count.run++;
      } else count.nothing++;
    }
    expect(count.right / n).toBeCloseTo(CORGI_RIGHT, 1);
    expect(count.other / n).toBeCloseTo(CORGI_OTHER, 1);
    expect(count.run / n).toBeCloseTo(CORGI_RUNS, 1);
    expect(count.nothing / n).toBeCloseTo(0.3, 1);
    expect(heard.size).toBe(CORGI_COMMANDS.length);
  });

  it('takes the recall and the special buttons as given, and draws the same from the same seed', () => {
    const rng = new Rng(1);
    for (const cmd of ['that_ll_do', 'battle_stations', 'heel_nip']) expect(corgiHears(cmd, rng)).toEqual({ does: 'cmd', cmd });
    const draw = (seed: number) => {
      const r = new Rng(seed);
      return Array.from({ length: 20 }, () => corgiHears('walk_on', r));
    };
    expect(draw(5)).toEqual(draw(5));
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
  it('never listens: every command sends him off in a direction of his own', () => {
    const rng = new Rng(3);
    const ways = new Set<number>();
    for (let i = 0; i < 200; i++) {
      const a = pugHears(CORGI_COMMANDS[i % CORGI_COMMANDS.length]!, rng);
      expect(a.does).toBe('run');
      if (a.does === 'run') ways.add(Math.floor((a.angle / (2 * Math.PI)) * 8));
    }
    expect(ways.size).toBe(8); // every way round
    expect(pugHears('that_ll_do', rng)).toEqual({ does: 'cmd', cmd: 'that_ll_do' }); // the recall a course starts with
  });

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
