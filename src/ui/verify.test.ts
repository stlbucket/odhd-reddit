import { describe, expect, it } from 'vitest';
import type { RunVerdict } from '../game/day-run';
import { verdictLine } from './verify';

const base = { ok: true as const, day: 4, username: 'shep', state: 'finished', verified: true, claimed: 1234567, replayed: 1234567, ticks: 5964, ticksReplayed: 5964, ms: 7700 };

describe('what `verify a run` says', () => {
  it('a match, a mismatch, a replay that ran out of time, one that cannot run, and no run at all', () => {
    expect(verdictLine({ ...base, outcome: 'match' })).toBe('VERIFIED: u/shep, day 4: score 1,234,567, replayed the same (5,964 ticks in 7.7 s)');
    expect(verdictLine({ ...base, outcome: 'mismatch', replayed: 900 })).toBe("MISMATCH: u/shep, day 4: claimed 1,234,567, replayed 900: the board now has the replay's (5,964 ticks in 7.7 s)");
    const late: RunVerdict = { ...base, outcome: 'out-of-time', verified: false, replayed: null, ticks: 19000, ticksReplayed: 18240, ms: 26010, state: 'abandoned' };
    expect(verdictLine(late)).toBe('UNVERIFIED: u/shep, day 4 (closed mid-way): the server ran out of time at tick 18,240 of 19,000 (26.0 s); claimed 1,234,567 stays listed');
    expect(verdictLine({ ...base, outcome: 'unreplayable', verified: false, replayed: null, message: 'recorded on sim version 4, this is version 5' })).toContain('cannot be replayed (recorded on sim version 4');
    expect(verdictLine({ ok: false, reason: 'no-run', message: 'no run of that player on day 4' })).toBe('not verified: no run of that player on day 4');
  });
});
