import { describe, expect, it } from 'vitest';
import { checkBlock, recordingOf, whyNotRecorded } from './recording';
import { Session } from './session';

// The capture button takes a game at any moment (owner 2026-11-27): the run so far is a recording that replays to exactly here.
describe('the game as it stands', () => {
  it('is a recording before it has finished, and the kept run once it has', () => {
    const s = new Session('pasture', 2026, true);
    s.issue('come_by');
    s.runTicks(200);
    s.issue('walk_on');
    s.runTicks(150);
    const mid = s.runNow()!;
    expect(mid.log).toMatchObject({ ticks: 350, claimed: { finished: false } });
    expect(whyNotRecorded(s.runMarks()!)).toBeNull();
    const checked = checkBlock(recordingOf(mid));
    expect(checked.ok ? 'replays exactly' : checked.message).toBe('replays exactly');

    s.runTicks(60); // the game went on: the block taken then is not changed by it
    expect(mid.log.ticks).toBe(350);
    expect(s.runNow()!.log.ticks).toBe(410);

    s.finishRun();
    expect(s.lastRun).not.toBeNull();
    expect(s.runNow()).toBe(s.lastRun);
  });
});
