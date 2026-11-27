import { describe, expect, it } from 'vitest';
import { playedResult } from './played';

describe("the day's run is already played", () => {
  it('says the title and the score of the run', () => {
    expect(playedResult('Trial Champion', 12480)).toEqual({ title: 'Trial Champion', score: '12,480 points' });
    expect(playedResult('Lost Tourist', 0)).toEqual({ title: 'Lost Tourist', score: '0 points' });
  });

  it('says so when nothing of the run was kept, and names no title', () => {
    expect(playedResult('', undefined)).toEqual({ title: '', score: 'no score was kept for it' });
  });
});
