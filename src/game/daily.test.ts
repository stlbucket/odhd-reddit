import { describe, expect, it } from 'vitest';
import { dailyAt, dailyCourse, DAILY_GAMES, DAY_ONE, dayDate, dayFlock, dayLabel, dayNumber, daySeed, FLOCK_MAX, FLOCK_MIN, parseDaily } from './daily';

describe('the day number', () => {
  it('is 1 on 27 Nov 2026 UTC and changes at midnight UTC', () => {
    expect(DAY_ONE).toBe('2026-11-27');
    expect(dayNumber(new Date('2026-11-27T00:00:00Z'))).toBe(1);
    expect(dayNumber(new Date('2026-11-27T23:59:59.999Z'))).toBe(1);
    expect(dayNumber(new Date('2026-11-28T00:00:00Z'))).toBe(2);
    expect(dayNumber(new Date('2026-11-30T13:00:00Z'))).toBe(4); // the first post on the public subreddit
    expect(dayNumber(new Date('2026-12-08T13:00:00Z'))).toBe(12);
    expect(dayNumber(new Date('2027-01-01T00:00:00Z'))).toBe(36);
  });

  it('is the UTC day, whatever the clock on the wall says', () => {
    expect(dayNumber(new Date('2026-11-27T18:00:00-08:00'))).toBe(2); // evening in California is the next day in UTC
    expect(dayNumber(new Date('2026-11-28T05:00:00+09:00'))).toBe(1); // morning in Tokyo is still the day before
  });

  it('is 0 or less before Day 1', () => {
    expect(dayNumber(new Date('2026-11-26T23:59:59Z'))).toBe(0);
    expect(dayNumber(new Date('2026-11-25T12:00:00Z'))).toBe(-1);
  });

  it('goes back to its date', () => {
    expect(dayDate(1)).toBe('2026-11-27');
    expect(dayDate(4)).toBe('2026-11-30');
    expect(dayDate(36)).toBe('2027-01-01');
    expect(dayDate(0)).toBe('2026-11-26');
    // how a day is named to players: the splash's words
    expect(dayLabel(1)).toBe('Day #1 · Fri 27 Nov');
    expect(dayLabel(4)).toBe('Day #4 · Mon 30 Nov');
    expect(dayLabel(36)).toBe('Day #36 · Fri 1 Jan');
    for (let day = -5; day < 400; day++) expect(dayNumber(new Date(`${dayDate(day)}T13:00:00Z`))).toBe(day);
  });
});

describe("a day's course", () => {
  /**
   * FROZEN: players have scores on these courses. If this fails, the change to daily.ts (or to `seedFrom` or `Rng`)
   * gives a day that was already posted another course. Do not update the numbers: undo the change.
   */
  it('is the same for ever: the first days, pinned', () => {
    expect([1, 2, 3, 4, 12].map(dailyCourse)).toEqual([
      { day: 1, pasture: { seed: 1167440287, sheep: 70 } },
      { day: 2, pasture: { seed: 3548110658, sheep: 58 } },
      { day: 3, pasture: { seed: 1717138121, sheep: 59 } },
      { day: 4, pasture: { seed: 686477660, sheep: 80 } },
      { day: 12, pasture: { seed: 3370655271, sheep: 63 } },
    ]);
  });

  it('is only Pasture for now, and Competition still has a seed of its own to be given one day', () => {
    expect(DAILY_GAMES).toEqual(['pasture']);
    expect(Object.keys(dailyCourse(1))).toEqual(['day', 'pasture']);
    expect(daySeed(1, 'competition')).not.toBe(daySeed(1, 'pasture'));
  });

  it('has a seed the sim takes (a whole number of 32 bits) and differs from day to day', () => {
    const seeds = new Set<number>();
    for (let day = -3; day <= 400; day++) {
      const seed = daySeed(day, 'pasture');
      expect(Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff).toBe(true);
      seeds.add(seed);
    }
    expect(seeds.size).toBe(404);
  });

  it('has a flock of 50 to 80, every size turning up', () => {
    const sizes = new Set<number>();
    for (let day = 1; day <= 2000; day++) {
      const n = dayFlock(day);
      expect(Number.isInteger(n) && n >= FLOCK_MIN && n <= FLOCK_MAX).toBe(true);
      sizes.add(n);
    }
    expect([FLOCK_MIN, FLOCK_MAX]).toEqual([50, 80]);
    expect(sizes.size).toBe(31);
  });

  it('is found from a date', () => {
    expect(dailyAt(new Date('2026-11-30T13:00:00Z'))).toEqual(dailyCourse(4));
  });
});

describe("reading a post's data", () => {
  it('takes what the server wrote, through JSON and back', () => {
    for (const day of [-2, 0, 1, 4, 300]) expect(parseDaily(JSON.parse(JSON.stringify(dailyCourse(day))))).toEqual(dailyCourse(day));
  });

  it('drops what it does not know, a Competition course among it', () => {
    expect(parseDaily({ ...dailyCourse(4), competition: { seed: 7 }, title: 'x' })).toEqual(dailyCourse(4));
  });

  it('answers null for anything that is not a day', () => {
    const good = dailyCourse(4);
    const bad: unknown[] = [
      undefined,
      null,
      'day 4',
      7,
      [],
      {},
      { day: 4 },
      { pasture: good.pasture },
      { ...good, day: '4' },
      { ...good, day: 4.5 },
      { ...good, pasture: null },
      { ...good, pasture: { seed: good.pasture.seed } },
      { ...good, pasture: { seed: -1, sheep: 60 } },
      { ...good, pasture: { seed: 2 ** 32, sheep: 60 } },
      { ...good, pasture: { seed: 1.5, sheep: 60 } },
      { ...good, pasture: { seed: '12', sheep: 60 } },
      { ...good, pasture: { seed: 12, sheep: 49 } },
      { ...good, pasture: { seed: 12, sheep: 81 } },
      { ...good, pasture: { seed: 12, sheep: 60.5 } },
    ];
    for (const data of bad) expect(parseDaily(data), JSON.stringify(data)).toBeNull();
  });
});
