import { describe, expect, it } from 'vitest';
import { Rng } from '../core/rng';
import { whyNotRecorded } from '../game/recording';
import { Session } from '../game/session';
import { CORGI_COMMANDS, CORGI_RIGHT, corgiHears, PUG_PARAMS } from './eggs';

describe('corgi mode', () => {
  it('does what he was told about three times in ten, and otherwise some other command', () => {
    const rng = new Rng(7);
    let right = 0;
    const heard = new Set<string>();
    for (let i = 0; i < 4000; i++) {
      const h = corgiHears('come_by', rng);
      expect(CORGI_COMMANDS).toContain(h);
      heard.add(h);
      if (h === 'come_by') right++;
    }
    expect(right / 4000).toBeGreaterThan(CORGI_RIGHT - 0.03);
    expect(right / 4000).toBeLessThan(CORGI_RIGHT + 0.03);
    expect(heard.size).toBe(CORGI_COMMANDS.length);
  });

  it('takes the recall and the special buttons as given, and draws the same from the same seed', () => {
    const rng = new Rng(1);
    for (const cmd of ['that_ll_do', 'battle_stations', 'heel_nip']) expect(corgiHears(cmd, rng)).toBe(cmd);
    const draw = (seed: number) => {
      const r = new Rng(seed);
      return Array.from({ length: 20 }, () => corgiHears('walk_on', r));
    };
    expect(draw(5)).toEqual(draw(5));
  });
});

describe('pug mode', () => {
  /** A pug's game of Pasture: the dog is worked hard, or (`worked` false) never leaves the handler's feet. */
  function pug(worked: boolean): Session {
    const s = new Session('pasture', 11, true);
    Object.assign(s.params, PUG_PARAMS);
    s.respawn();
    for (const cmd of ['come_by', 'walk_on', 'away', 'walk_on']) {
      if (worked) s.issue(cmd);
      s.runTicks(300);
    }
    return s;
  }
  const sheepOf = (s: Session) => (s.sim.sheep as { pos: { x: number; y: number } }[]).map((a) => [a.pos.x, a.pos.y]);

  it('the sheep go on exactly as if the dog were not there', () => {
    const worked = pug(true);
    const idle = pug(false);
    const d = (s: Session) => (s.sim.dog as { pos: { x: number; y: number } }).pos;
    expect(Math.hypot(d(worked).x - d(idle).x, d(worked).y - d(idle).y)).toBeGreaterThan(50); // he did go out and work
    expect(sheepOf(worked)).toEqual(sheepOf(idle));
  });

  it('is a game on changed settings: not kept, captured or counted', () => {
    const s = pug(true);
    expect(s.runLog().tuned).toBe(true);
    expect(whyNotRecorded(s.runLog())).not.toBeNull();
  });
});
