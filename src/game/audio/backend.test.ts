import { describe, expect, it, vi } from 'vitest';
import { Rng } from '../../core/rng';
import { SoundBackend } from './backend';

function backendWith(state: string) {
  const calls: string[] = [];
  const ctx = {
    state,
    resume: () => (calls.push('resume'), Promise.resolve()),
    suspend: () => (calls.push('suspend'), Promise.resolve()),
  };
  const be = new SoundBackend(new Rng(1), () => null);
  be.ctx = ctx as unknown as AudioContext;
  (be as unknown as { markAt: number }).markAt = performance.now(); // just started: not a stalled clock
  return { be, calls };
}

describe('SoundBackend holds', () => {
  it('resumes a suspended context when nothing holds the sound', () => {
    const { be, calls } = backendWith('suspended');
    be.unlock();
    expect(calls).toEqual(['resume']);
  });

  it("resumes WebKit's interrupted context too (iPhones before the first tap, or after the app was left)", () => {
    const { be, calls } = backendWith('interrupted');
    be.unlock();
    expect(calls).toEqual(['resume']);
  });

  it('leaves a running or closed context alone', () => {
    for (const state of ['running', 'closed']) {
      const { be, calls } = backendWith(state);
      be.unlock();
      expect(calls).toEqual([]);
    }
  });

  it('suspends while held and resumes when let go', () => {
    const { be, calls } = backendWith('running');
    vi.useFakeTimers();
    be.setHeld('pause', true);
    expect(calls).toEqual([]); // silent first, stopped a moment later
    vi.advanceTimersByTime(100);
    vi.useRealTimers();
    expect(calls).toEqual(['suspend']);
    (be.ctx as unknown as { state: string }).state = 'suspended';
    be.unlock(); // a tap while paused does not start the sound
    expect(calls).toEqual(['suspend']);
    be.setHeld('pause', false);
    expect(calls).toEqual(['suspend', 'resume']);
  });

  it('restarts a context that says it is running on the first tap after the page was left', async () => {
    const { be, calls } = backendWith('running');
    (be as unknown as { away: boolean }).away = true;
    be.unlock();
    await Promise.resolve();
    await Promise.resolve();
    expect(calls).toEqual(['suspend', 'resume']);
    be.unlock(); // the next tap leaves it alone
    expect(calls).toEqual(['suspend', 'resume']);
  });
});
