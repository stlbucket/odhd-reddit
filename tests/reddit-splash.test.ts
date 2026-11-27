import { describe, expect, it } from 'vitest';
import { dateOfDay, DAY_ONE, dayLabel, splashDay } from '../reddit/app/src/shared/day-label';
import { dailyCourse, DAY_ONE as GAME_DAY_ONE, dayDate, dayLabel as gameDayLabel } from '../src/game/daily';

describe("the splash's day line (plan M10)", () => {
  it('names the day as the post title does', () => {
    expect(dayLabel(1)).toBe('Day #1 · Fri 27 Nov');
    expect(dayLabel(4)).toBe('Day #4 · Mon 30 Nov');
    expect(dayLabel(36)).toBe('Day #36 · Fri 1 Jan');
  });

  it("counts days from the game's Day 1, as the game does", () => {
    expect(DAY_ONE).toBe(GAME_DAY_ONE);
    for (const day of [1, 2, 5, 35, 36, 400]) expect(dateOfDay(day)).toBe(dayDate(day));
  });

  it('names a day as the game does by its clock (fixes 2026-11-27 a)', () => {
    expect(gameDayLabel(1)).toBe('Day #1 · Fri 27 Nov');
    for (const day of [1, 2, 4, 5, 35, 36, 37, 400, 1000]) expect(gameDayLabel(day)).toBe(dayLabel(day));
  });

  it("reads the day from a post's data, and shows nothing for a post that carries none", () => {
    expect(splashDay(dailyCourse(4))).toBe('Day #4 · Mon 30 Nov');
    expect(splashDay(JSON.parse(JSON.stringify(dailyCourse(1))))).toBe('Day #1 · Fri 27 Nov');
    for (const none of [undefined, null, {}, 'x', { day: '4' }, { day: 0 }, { day: 1.5 }]) expect(splashDay(none)).toBeNull();
  });
});
