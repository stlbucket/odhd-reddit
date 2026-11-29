import { describe, expect, it } from 'vitest';
import { isSavedKey } from '../game/saved';
import { COUNT_FROM, COUNT_STEP_MS, countAt, RAM_HELP, RAM_HELP_KEY } from './standoff-intro';

describe('the count before a stand-off', () => {
  it('shows 3, 2, 1, each for a step, and is then over', () => {
    expect(COUNT_FROM).toBe(3);
    expect(countAt(0)).toBe(3);
    expect(countAt(COUNT_STEP_MS - 1)).toBe(3);
    expect(countAt(COUNT_STEP_MS)).toBe(2);
    expect(countAt(2 * COUNT_STEP_MS)).toBe(1);
    expect(countAt(3 * COUNT_STEP_MS - 1)).toBe(1);
    expect(countAt(3 * COUNT_STEP_MS)).toBeNull();
  });

  it('begins at 3 whatever the clock says', () => {
    expect(countAt(-50)).toBe(3);
  });
});

describe('the first stand-off’s card', () => {
  it('is remembered for the player, by a key a server keeps', () => {
    expect(isSavedKey(RAM_HELP_KEY)).toBe(true);
  });

  it('says the count, the press and that nothing else works', () => {
    const all = RAM_HELP.lines.join(' ');
    expect(all).toContain('3-2-1');
    expect(all).toContain('nip');
    expect(all).toContain('green');
    expect(all).toContain('No other button');
  });
});
