import { describe, expect, it } from 'vitest';
import { FixedStepLoop } from './loop';
import { Rng, seedFrom } from './rng';

describe('Rng', () => {
  it('replays the same sequence for the same seed', () => {
    const a = new Rng(42);
    const b = new Rng(42);
    const xs = Array.from({ length: 100 }, () => a.next());
    expect(Array.from({ length: 100 }, () => b.next())).toEqual(xs);
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
    expect(new Rng(43).next()).not.toBe(xs[0]);
  });

  it('keeps int and range inside their bounds', () => {
    const r = new Rng(7);
    for (let i = 0; i < 1000; i++) {
      const n = r.int(1, 6);
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(6);
      const f = r.range(-2, 2);
      expect(f).toBeGreaterThanOrEqual(-2);
      expect(f).toBeLessThan(2);
    }
    expect(() => r.pick([])).toThrow();
  });

  it('seeds from numbers and strings', () => {
    expect(seedFrom('42')).toBe(42);
    expect(seedFrom(null, 9)).toBe(9);
    expect(seedFrom('level-2')).toBe(seedFrom('level-2'));
    expect(seedFrom('level-2')).not.toBe(seedFrom('level-3'));
  });
});

describe('FixedStepLoop', () => {
  it('runs whole ticks and carries the remainder', () => {
    const loop = new FixedStepLoop({ step: 0.01, maxTicks: 100 });
    const ticks: number[] = [];
    const alpha = loop.advance(0.035, (_dt, t) => ticks.push(t));
    expect(ticks).toEqual([0, 1, 2]);
    expect(alpha).toBeCloseTo(0.5, 5);
    loop.advance(0.005, (_dt, t) => ticks.push(t));
    expect(ticks).toEqual([0, 1, 2, 3]);
  });

  it('caps ticks per frame and drops the backlog', () => {
    const loop = new FixedStepLoop({ step: 0.01, maxTicks: 5 });
    let n = 0;
    loop.advance(1, () => n++);
    expect(n).toBe(5);
    expect(loop.dropped).toBeGreaterThan(0.9);
    n = 0;
    loop.advance(0.01, () => n++);
    expect(n).toBe(1);
  });

  it('ignores zero, negative and NaN elapsed time', () => {
    const loop = new FixedStepLoop();
    let n = 0;
    for (const e of [0, -1, Number.NaN]) loop.advance(e, () => n++);
    expect(n).toBe(0);
  });

  it('runTicks is exact', () => {
    const loop = new FixedStepLoop();
    let n = 0;
    loop.runTicks(120, () => n++);
    expect(n).toBe(120);
    expect(loop.tick).toBe(120);
  });
});
