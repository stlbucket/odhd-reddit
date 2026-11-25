import { describe, expect, it } from 'vitest';
import { Playback } from './playback';
import { checkBlock, checkRecording, type Recording, recordingOf, whyNotRecorded } from './recording';
import { fingerprintOf, replayFingerprint, replayRun } from './runlog';
import { Session } from './session';

/** A played game: a command every 40 ticks until the demo handler is given the dog to finish it, as a recording. */
function played(mode: 'pasture' | 'competition', seed: number, upright: boolean): { session: Session; recording: Recording } {
  const s = new Session(mode, seed, upright);
  s.issue('that_ll_do'); // the page's own first input (app.ts startMode)
  const pad = ['away', 'walk_on', 'come_by_easy', 'lie_down', 'come_by', 'walk_on'];
  for (let k = 0; k < 240; k += 40) {
    s.issue(pad[(k / 40) % pad.length]!);
    s.runTicks(40);
  }
  s.takeThese(0);
  s.runTicks(7);
  s.finishRun();
  if (!s.lastRun) throw new Error('the run was not kept');
  return { session: s, recording: recordingOf(s.lastRun) };
}

/** Frames of uneven length, as a slow phone gives them: 1 to 4 ticks each. */
function frames(s: Session, ticks: number): void {
  const sizes = [1, 3, 2, 4, 1, 1, 2];
  for (let done = 0, i = 0; done < ticks; i++) {
    const n = Math.min(sizes[i % sizes.length]!, ticks - done);
    s.advance(n * s.loop.step + 1e-9);
    done += n;
  }
}

describe('the last finished run', () => {
  it('is kept when the run ends, with the fingerprint a replay of its log comes to', () => {
    const s = new Session('competition', 5, true);
    expect(s.lastRun).toBeNull();
    s.setDemo(true);
    // frames of three ticks: the run is kept after the frame it ended in, a tick or two past its end
    for (let i = 0; i < 60 * 80 && !s.lastRun; i++) s.advance(3 * s.loop.step + 1e-9);
    const kept = s.lastRun!;
    expect(kept.log.claimed.finished).toBe(true);
    expect(kept.log.demo).toBe(true);
    const replay = replayRun(kept.log);
    if (!replay.ok) throw new Error(replay.message);
    expect(replay.matches).toBe(true);
    expect(replayFingerprint(replay)).toBe(kept.fingerprint);
    // it stays, as it was, while the game goes on and until the next run ends
    s.runTicks(30);
    s.restart();
    s.runTicks(30);
    expect(s.lastRun).toBe(kept);
    s.finishRun();
    expect(s.lastRun).not.toBe(kept);
    expect(whyNotRecorded(s.lastRun!.log)).toBeNull(); // a restart begins on a new sim: it replays too
    expect(whyNotRecorded(kept.log)).toBeNull();
    expect(whyNotRecorded({ fresh: false, tuned: false })).toMatch(/new sim/);
    expect(whyNotRecorded({ fresh: true, tuned: true })).toMatch(/changed settings/);
  });
});

describe('a recording', () => {
  it('is checked by replaying it: an altered one is refused', () => {
    const { recording } = played('pasture', 11, true);
    const text = JSON.stringify(recording);
    expect(checkRecording(`[replay] ${text}\n`)).toMatchObject({ ok: true });
    const alter = (fn: (r: Recording) => void) => {
      const r = JSON.parse(text) as Recording;
      fn(r);
      const c = checkBlock(r);
      return c.ok ? 'accepted' : c.message;
    };
    expect(alter((r) => (r.log.claimed.score += 1))).toMatch(/replay scored/);
    expect(alter((r) => (r.fingerprint = '00000000'))).toMatch(/fingerprint/);
    expect(alter((r) => r.log.inputs.splice(2, 1))).toMatch(/replay scored|fingerprint/);
    expect(alter((r) => (r.log.simVersion += 1))).toMatch(/sim version/);
    expect(alter((r) => (r.log.fresh = false))).toMatch(/does not replay/);
    expect(alter((r) => ((r as { kind: string }).kind = 'something'))).toMatch(/not a recording/);
    expect(checkRecording(text.slice(0, text.length - 40))).toMatchObject({ ok: false });
    expect(checkRecording('nothing here')).toMatchObject({ ok: false });
  });
});

describe('the recorded-game player', () => {
  it('plays a recording into a live session to the recorded fingerprint, whatever the frames', () => {
    const { recording } = played('competition', 9, true);
    for (const drive of [(s: Session, n: number) => s.runTicks(n), frames]) {
      const s = new Session('pasture', 1, true); // some other game was on
      s.runTicks(50);
      const seen: string[] = [];
      const p = new Playback(s, recording, (q) => seen.push(q.state));
      expect(p.start()).toBeNull();
      expect(s.mode).toBe('competition');
      expect(s.playing).toBe(true);
      drive(s, recording.log.ticks - 1);
      expect(p.state).toBe('playing');
      drive(s, 20); // a frame may run past the end: the comparison is made on the recording's last tick
      expect(p.state).toBe('exact');
      expect(p.endedAt).toBe(recording.fingerprint);
      expect(seen).toEqual(['exact']);
      expect(s.playing).toBe(false);
      expect(s.demoRun).toBe(s.sim.run); // never a best
      expect(s.lastRun).toBeNull(); // and not the player's last game
    }
  });

  it('waits out a pause', () => {
    const { recording } = played('pasture', 4, false);
    const s = new Session('pasture', 1, false);
    const p = new Playback(s, recording);
    p.start();
    s.advance(100 * s.loop.step + 1e-9);
    s.paused = true;
    s.advance(1);
    s.paused = false;
    frames(s, recording.log.ticks);
    expect(p.state).toBe('exact');
  });

  it('plays a demo-handler run, and says when the game did not end where the recording did', () => {
    const s0 = new Session('competition', 5, true);
    s0.setDemo(true);
    while (!s0.lastRun) s0.runTicks(1);
    const recording = recordingOf(s0.lastRun);
    const s = new Session('pasture', 2, true);
    const p = new Playback(s, recording);
    p.start();
    frames(s, recording.log.ticks);
    expect(p.state).toBe('exact');
    expect(s.runLog().demo).toBe(false); // the handler was not driving: its commands came from the recording

    const wrong = new Playback(s, { ...recording, fingerprint: 'deadbeef' });
    wrong.start();
    frames(s, recording.log.ticks);
    expect(wrong.state).toBe('differs');
    expect(wrong.endedAt).toBe(recording.fingerprint);
  });

  it('gives the dog back at a press from the player, and the game goes on', () => {
    const { recording } = played('competition', 9, true);
    const s = new Session('competition', 1, true);
    const p = new Playback(s, recording);
    p.start();
    frames(s, 60);
    s.heelNip(); // no stand-off is on: nothing was pressed
    expect(p.state).toBe('playing');
    const before = fingerprintOf(s.bodies(), s.runLog().claimed);
    s.issue('away');
    expect(p.state).toBe('taken');
    expect(s.playing).toBe(false);
    frames(s, recording.log.ticks);
    expect(p.state).toBe('taken');
    expect(fingerprintOf(s.bodies(), s.runLog().claimed)).not.toBe(before);
    expect(s.demoRun).toBe(s.sim.run); // still never a best
    s.finishRun();
    expect(s.lastRun).toBeNull(); // a game a recording was played into is not captured
  });

  it('is ended by the demo, a new course, or another recording', () => {
    const { recording } = played('competition', 9, true);
    const s = new Session('competition', 1, true);
    const a = new Playback(s, recording);
    a.start();
    s.setDemo(true);
    expect(a.state).toBe('taken');
    const b = new Playback(s, recording);
    b.start();
    expect(s.demo).toBe(false);
    s.setSeed(3);
    expect(b.state).toBe('taken');
    const c = new Playback(s, recording);
    c.start();
    const d = new Playback(s, recording);
    d.start();
    expect(c.state).toBe('taken');
    frames(s, recording.log.ticks);
    expect(d.state).toBe('exact');
  });

  it('refuses a recording of the other field', () => {
    const { recording } = played('pasture', 4, false);
    const s = new Session('pasture', 1, true);
    expect(new Playback(s, recording).start()).toMatch(/landscape field/);
    expect(s.playing).toBe(false);
  });
});
