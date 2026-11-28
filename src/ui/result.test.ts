import { describe, expect, it } from 'vitest';
import type { Board, BoardRow } from '../game/day-run';
import { Session } from '../game/session';
import { bustCause, bustReasonIn, placeSaid } from './result';

const row = (rank: number, you: boolean): BoardRow => ({ rank, username: `p${rank}`, title: 'Drover', score: 1000 - rank, ticks: 600, verified: false, you });

describe('the result of a run (plan M7)', () => {
  it("says a bust's cause in one line, by the strike's reason", () => {
    expect(bustCause('slam')).toBe('third strike: a sheep hit the fence');
    expect(bustCause('panic')).toBe('third strike: the flock is panicking');
    expect(bustCause('injury')).toBe('third strike: a sheep is down');
    expect(bustCause('mortar')).toBe('third strike: a sheep lost to a shell');
    expect(bustCause(null)).toBe('third strike');
    expect(bustCause('something new')).toBe('third strike');
  });

  it('finds the strike that bust the run among the score events', () => {
    expect(bustReasonIn([])).toBeNull();
    expect(bustReasonIn([{ kind: 'strike', reason: 'slam' }, { kind: 'gate' }])).toBeNull();
    expect(bustReasonIn([{ kind: 'strike', reason: 'slam' }, { kind: 'strike', reason: 'panic', bust: true }, { kind: 'chain' }])).toBe('panic');
  });

  it("reads the cause off the sim's own third strike", () => {
    const sim = new Session('pasture', 7, true).sim as unknown as { strike(reason: string, x: number, y: number): boolean; run: { t: number; bust: boolean }; p: { strikeCooldown: number }; scoreEvents: { kind?: string; bust?: boolean; reason?: string }[] };
    for (const reason of ['panic', 'injury', 'slam']) {
      expect(sim.strike(reason, 0, 0)).toBe(true);
      sim.run.t += sim.p.strikeCooldown + 1;
    }
    expect(sim.run.bust).toBe(true);
    expect(bustCause(bustReasonIn(sim.scoreEvents))).toBe('third strike: a sheep hit the fence');
  });

  it("says the player's place on the day's board, and nothing when there is none", () => {
    const you = row(3, true);
    const board: Board = { day: 4, top: [row(1, false), row(2, false), you], you, of: 41 };
    expect(placeSaid(board)).toBe('today · 3 of 41');
    expect(placeSaid({ ...board, top: [row(1, false)], you: null })).toBe('');
  });
});
