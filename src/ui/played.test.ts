import { describe, expect, it } from 'vitest';
import type { Board, BoardRow } from '../game/day-run';
import { boardSaid, playedResult } from './played';

describe("the day's run is already played", () => {
  it('says the title and the score of the run', () => {
    expect(playedResult('Trial Champion', 12480)).toEqual({ title: 'Trial Champion', score: '12,480 points', cause: '' });
    expect(playedResult('Lost Tourist', 0)).toEqual({ title: 'Lost Tourist', score: '0 points', cause: '' });
  });

  it('says BUST and its cause for a bust, not the title of no points (plan M7)', () => {
    expect(playedResult('Lost Tourist', 0, 'third strike: a sheep hit the fence')).toEqual({ title: 'BUST', score: '0 points', cause: 'third strike: a sheep hit the fence' });
  });

  it('says so when nothing of the run was kept, and names no title', () => {
    expect(playedResult('', undefined)).toEqual({ title: '', score: 'no score was kept for it', cause: '' });
  });
});

describe("the day's board in the popup", () => {
  const row = (rank: number, username: string, score: number, more: Partial<BoardRow> = {}): BoardRow => ({ rank, username, title: 'Drover', score, ticks: 600, verified: false, you: false, ...more });
  const top = [row(1, 'a', 12480, { verified: true, title: 'Trial Champion' }), row(2, 'b', 900)];

  it('writes a row as place, name, title, points and a tick only where the run was replayed', () => {
    const said = boardSaid({ day: 4, of: 2, top, you: null });
    expect(said.lines).toEqual([
      { place: '1', name: 'a', title: 'Trial Champion', points: '12,480', tick: '✓', you: false, below: false },
      { place: '2', name: 'b', title: 'Drover', points: '900', tick: '', you: false, below: false },
    ]);
    expect(said.head).toBe("today's board · 2 runs");
  });

  it("names the player's place, and adds their row below when it is not among the best", () => {
    const mine = row(2, 'b', 900, { you: true });
    const among: Board = { day: 4, of: 2, top: [top[0]!, mine], you: mine };
    expect(boardSaid(among).head).toBe("today's board · you are 2 of 2");
    expect(boardSaid(among).lines.map((l) => [l.name, l.you, l.below])).toEqual([['a', false, false], ['b', true, false]]);
    const low = row(9, 'me', 40, { you: true });
    const said = boardSaid({ day: 4, of: 12, top, you: low });
    expect(said.head).toBe("today's board · you are 9 of 12");
    expect(said.lines.at(-1)).toEqual({ place: '9', name: 'me', title: 'Drover', points: '40', tick: '', you: true, below: true });
  });

  it('says nothing of a place to a player who has none, and says so when the board is empty', () => {
    expect(boardSaid({ day: 4, of: 1, top: [top[0]!], you: null }).head).toBe("today's board · 1 run");
    expect(boardSaid({ day: 4, of: 0, top: [], you: null })).toEqual({ head: "today's board · no runs on it yet", lines: [] });
  });
});
