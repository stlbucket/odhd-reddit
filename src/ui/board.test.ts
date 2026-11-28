import { describe, expect, it } from 'vitest';
import { boardOpen, boardWhere } from './board';
import type { BoardLine } from './played';

const line = (place: number, below = false): BoardLine => ({ place: String(place), name: `p${place}`, title: 'Drover', points: '9', tick: '', you: below, below });

describe("the trophy button's board says which places nobody has yet, in one line", () => {
  it('names the open places, not counting the row below the best', () => {
    expect(boardOpen([line(1), line(2), line(14, true)])).toBe('Places 3 to 10 are still open today.');
    expect(boardOpen(Array.from({ length: 9 }, (_, i) => line(i + 1)))).toBe('Place 10 is still open today.');
    expect(boardOpen([])).toBe('All 10 places are open today.');
  });

  it('says nothing of a full board', () => {
    expect(boardOpen(Array.from({ length: 10 }, (_, i) => line(i + 1)))).toBe('');
  });

  it("leaves the popup's own name out of the heading: its title says it", () => {
    expect(boardWhere("today's board · you are 2 of 2")).toBe('you are 2 of 2');
    expect(boardWhere("today's board · no runs on it yet")).toBe('no runs on it yet');
  });
});
