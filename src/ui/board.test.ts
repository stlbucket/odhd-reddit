import { describe, expect, it } from 'vitest';
import { BOARDS_SAID, BOARD_TURN_KEY, BOARD_TURN_MS, boardOpen, boardSlots, boardTint, boardWhere, swipeOf, turned } from './board';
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

describe("the trophy button's popup: ten slots a board, and the boards going round (owner 2026-11-29)", () => {
  it('a board is its ten slots whatever is on it: the runs, a line for each open place, then the row below', () => {
    const slots = boardSlots([line(1), line(2), line(14, true)]);
    expect(slots.map((l) => l.place)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '14']);
    expect(slots.map((l) => !!l.open)).toEqual([false, false, true, true, true, true, true, true, true, true, false]);
    expect(slots[2]).toMatchObject({ name: '', title: '', points: '', you: false, below: false });
    expect(boardSlots([]).map((l) => [l.place, l.open])).toEqual(Array.from({ length: 10 }, (_, i) => [String(i + 1), true]));
    expect(boardSlots(Array.from({ length: 10 }, (_, i) => line(i + 1))).some((l) => l.open)).toBe(false); // a full board has no open slot
  });

  it('goes round at either end, every 8 seconds', () => {
    expect(BOARD_TURN_MS).toBe(8000);
    expect([turned(0, 1, 8), turned(7, 1, 8), turned(0, -1, 8), turned(3, -1, 8)]).toEqual([1, 0, 7, 2]);
    expect([turned(0, 1, 1), turned(0, -1, 1), turned(0, 1, 0)]).toEqual([0, 0, 0]); // one board, or none: nowhere to go
    expect(BOARD_TURN_KEY).toBe('odhd.boards.turn.v1');
  });

  it("each board has a background of its own: the day's the sheet, the library games' five tints in turn", () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7].map(boardTint)).toEqual([0, 1, 2, 3, 4, 5, 1, 2]);
  });

  it("a board's button says play, or that it is played", () => {
    expect([BOARDS_SAID.play, BOARDS_SAID.played]).toEqual(['play', 'already played today']);
  });

  it('a swipe to the left is the next board, to the right the one before, and a short or an upright drag is neither', () => {
    expect([swipeOf(-80, 5), swipeOf(80, -5)]).toEqual([1, -1]);
    expect([swipeOf(-30, 0), swipeOf(30, 0)]).toEqual([0, 0]); // too short: a tap
    expect([swipeOf(-60, 90), swipeOf(50, -40)]).toEqual([0, 0]); // the popup being scrolled
  });
});
