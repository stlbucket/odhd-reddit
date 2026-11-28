import { describe, expect, it } from 'vitest';
import { boardFilled } from './board';
import type { BoardLine } from './played';

const line = (place: number, below = false): BoardLine => ({ place: String(place), name: `p${place}`, title: 'Drover', points: '9', tick: '', you: below, below });

describe("the trophy button's board is always ten places", () => {
  it('fills the places nobody has with dashes, ahead of the row below', () => {
    const filled = boardFilled([line(1), line(2), line(14, true)]);
    expect(filled.map((f) => f.line.place)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '14']);
    expect(filled.map((f) => f.empty)).toEqual([false, false, true, true, true, true, true, true, true, true, false]);
    expect(filled[2]!.line).toMatchObject({ name: '—', title: '—', points: '—' });
    expect(boardFilled([])).toHaveLength(10);
    expect(boardFilled(Array.from({ length: 10 }, (_, i) => line(i + 1))).every((f) => !f.empty)).toBe(true);
  });
});
