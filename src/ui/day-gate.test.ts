import { describe, expect, it } from 'vitest';
import { dailyCourse } from '../game/daily';
import { DAY_DONE_KEY, DayGate, gateState, scoredDay } from './day-gate';
import type { KV } from './records';

const memory = (): KV & { map: Map<string, string> } => {
  const map = new Map<string, string>();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), } as KV & { map: Map<string, string> };
};

const day = dailyCourse(3);
const course = { mode: 'pasture', seed: day.pasture.seed, sheep: day.pasture.sheep };

describe("the day's run comes first", () => {
  it('holds nothing back on a host without it (the website), day or no day', () => {
    const gate = new DayGate(memory(), false);
    gate.setDaily(day);
    expect(gate.pending).toBe(false);
    expect(gateState(gate, course, false)).toBe('open');
  });

  it('holds nothing back where there is no day', () => {
    const gate = new DayGate(memory(), true);
    gate.setDaily(null);
    expect(gate.pending).toBe(false);
    expect(gate.isDay(course)).toBe(false);
  });

  it("is pending until the day's run is finished, and knows the day's course from any other", () => {
    const gate = new DayGate(memory(), true);
    gate.setDaily(day);
    expect(gate.pending).toBe(true);
    expect(gateState(gate, course, false)).toBe('day');
    expect(gateState(gate, course, true)).toBe('before'); // a recorded game playing is never the day's run
    expect(gateState(gate, { ...course, seed: course.seed + 1 }, false)).toBe('before');
    expect(gateState(gate, { ...course, sheep: null }, false)).toBe('before'); // the game's own flock, not the day's
    expect(gateState(gate, { ...course, mode: 'competition' }, false)).toBe('before');
    gate.finish();
    expect(gate.pending).toBe(false);
    expect(gateState(gate, course, false)).toBe('open');
  });

  it('holds nothing back from a visitor who is not logged in, and remembers nothing for them (plan M14)', () => {
    const kv = memory();
    const gate = new DayGate(kv, true);
    gate.setDaily(day, null, true);
    expect(gate.pending).toBe(false);
    expect(gateState(gate, course, false)).toBe('open');
    expect(gate.isDay(course)).toBe(true); // the course is still the day's: its result says practice
    expect(gate.label).toBe('Day #3 · Sun 29 Nov');
    gate.finish();
    expect(kv.map.has(DAY_DONE_KEY)).toBe(false);
    // logged in on the next load, the server says unused: the day's run comes first, as for anyone
    const after = new DayGate(kv, true);
    after.setDaily(day, false);
    expect(after.pending).toBe(true);
  });

  it("names the day as the splash does, and nothing where there is no day", () => {
    const gate = new DayGate(null, true);
    expect(gate.label).toBeNull();
    gate.setDaily(dailyCourse(1));
    expect(gate.label).toBe('Day #1 · Fri 27 Nov');
    gate.finish();
    expect(gate.label).toBe('Day #1 · Fri 27 Nov'); // the result of the day's run still carries it
  });

  it('remembers a finished day across a reload, and only that day', () => {
    const kv = memory();
    const gate = new DayGate(kv, true);
    gate.setDaily(day);
    gate.finish();
    expect(kv.map.get(DAY_DONE_KEY)).toBe('3');
    const again = new DayGate(kv, true);
    again.setDaily(day);
    expect(again.pending).toBe(false);
    const tomorrow = new DayGate(kv, true);
    tomorrow.setDaily(dailyCourse(4));
    expect(tomorrow.pending).toBe(true);
  });

  it('works for the page load when storage is refused or missing', () => {
    const refuses = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); } } as unknown as KV;
    for (const kv of [refuses, null]) {
      const gate = new DayGate(kv, true);
      gate.setDaily(day);
      expect(gate.pending).toBe(true);
      gate.finish();
      expect(gate.pending).toBe(false);
    }
  });

  it("the server's word on the attempt decides, whatever the device remembers (plan M5)", () => {
    const kv = memory();
    kv.setItem(DAY_DONE_KEY, String(day.day)); // this device thinks the day is done
    const gate = new DayGate(kv, true);
    gate.setDaily(day, false); // the server: unused
    expect(gate.pending).toBe(true);
    expect(gate.day).toBe(day.day);

    const other = memory(); // another device, which remembers nothing
    const there = new DayGate(other, true);
    there.setDaily(day, true); // the server: spent
    expect(there.pending).toBe(false);
    expect(gateState(there, course, false)).toBe('open');
    expect(other.map.get(DAY_DONE_KEY)).toBe(String(day.day)); // and now it remembers

    const alone = new DayGate(kv, true);
    alone.setDaily(day, null); // nobody says: the device's own memory
    expect(alone.pending).toBe(false);
    alone.setDaily(null, true);
    expect(alone.day).toBeNull();
  });

  it("says which run may begin the day's scored one: the day's course, not held, and never a recorded game's (plan M12)", () => {
    const gate = new DayGate(memory(), true);
    gate.setDaily(day);
    const run = {};
    const up = { ...course, playing: false, playbackRun: null, run };
    expect(scoredDay(gate, up, false)).toBe(day.day);
    expect(scoredDay(gate, up, true)).toBeNull(); // held behind "ready?"
    expect(scoredDay(gate, { ...up, seed: course.seed + 1 }, false)).toBeNull(); // another course
    // a tutorial is a recorded game: nobody's run while it plays, and after `take the dog`, even were its course the day's
    expect(scoredDay(gate, { ...up, playing: true, playbackRun: run }, false)).toBeNull();
    expect(scoredDay(gate, { ...up, playbackRun: run }, false)).toBeNull();
    expect(scoredDay(gate, { ...up, playbackRun: {} }, false)).toBe(day.day); // an earlier recorded game's run, long gone
    gate.finish();
    expect(scoredDay(gate, up, false)).toBeNull(); // the day's run is played: what follows is free play
  });
});
