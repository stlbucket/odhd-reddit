import { describe, expect, it } from 'vitest';
import { inputKey, lessonFor, momentLesson, pressesFor, readField } from './coach';
import { LEAD_TICKS, type Moments, Playback } from './playback';
import { checkBlock, checkRecording, type Recording, recordingOf, whyNotRecorded } from './recording';
import { RECORDINGS } from './recordings';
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
    expect(s.runNow()).toBeNull(); // nor is it the game on the page to capture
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

describe('a recorded game watched as a demo or a tutorial', () => {
  it('opens no more than two seconds before its first command, and still replays exactly', () => {
    // (made here: the library's own games are 0 seconds long until they are played again on sim version 6)
    const g = new Session('pasture', 4, true);
    g.issue('that_ll_do'); // the page's own first input (app.ts startMode)
    g.runTicks(200);
    for (const cmd of ['away', 'walk_on']) {
      g.issue(cmd);
      g.runTicks(90);
    }
    g.finishRun();
    const recording = recordingOf(g.lastRun!);
    const first = recording.log.inputs.find((_, i) => new Playback(new Session('pasture', 1, true), recording).explains(i))![0];
    expect(first).toBeGreaterThan(LEAD_TICKS); // (a person's game: it begins with a look at the field)
    const s = new Session('pasture', 1, recording.log.upright);
    const p = new Playback(s, recording, undefined, true);
    expect(p.start()).toBeNull();
    expect(p.opening).toBe(true);
    expect(s.runTick).toBe(first - LEAD_TICKS);
    expect(p.lead).toBe(first - LEAD_TICKS);
    s.runTicks(600); // it holds there until it is answered
    expect(s.runTick).toBe(first - LEAD_TICKS);
    p.open();
    s.runTicks(LEAD_TICKS);
    expect(p.pending?.[0]).toBe(first);
    for (let guard = 0; p.state === 'playing' && guard < 100000; guard++) {
      if (p.pending || p.moment) p.ack();
      else s.runTicks(30);
    }
    expect(p.state).toBe('exact');
    // watched as a replay it is played from its first tick
    const r = new Session('pasture', 1, recording.log.upright);
    const q = new Playback(r, recording);
    expect(q.start()).toBeNull();
    expect(r.runTick).toBe(0);
  });

  it('stops before each command, gives it on its own tick when answered, and still replays exactly', () => {
    const { recording } = played('competition', 9, true);
    for (const drive of [(s: Session, n: number) => s.runTicks(n), frames]) {
      const s = new Session('pasture', 1, true);
      const p = new Playback(s, recording, undefined, true);
      expect(p.start()).toBeNull();
      expect(p.opening).toBe(true); // it holds until the page has said what the game is for and been answered
      expect(s.runTick).toBe(p.leadOf());
      drive(s, 30);
      expect(s.runTick).toBe(p.lead);
      p.open();
      const stops: [number, string][] = [];
      for (let guard = 0; p.state === 'playing' && guard < 10000; guard++) {
        if (p.pending) {
          expect(s.waiting).toBe(true);
          const tick = s.runTick;
          expect(p.pending[0]).toBe(tick); // stopped on the tick it lands on, not yet given
          const before = JSON.stringify(s.bodies());
          drive(s, 30); // nothing moves while it waits, however long
          s.advance(1);
          expect(s.runTick).toBe(tick);
          expect(JSON.stringify(s.bodies())).toBe(before);
          stops.push([tick, lessonFor(s.sim, p.pending).name]);
          expect(p.stopCount.at).toBe(stops.length);
          p.ack();
        } else drive(s, 7);
      }
      // every input but the page's own that'll do at the start and the F key's finish at the end
      const want = recording.log.inputs.filter((i, n) => i[1] !== 'finish' && !(n === 0 && i[0] === 0));
      expect(stops.map((x) => x[0])).toEqual(want.map((i) => i[0]));
      expect(stops.length).toBe(p.stopCount.of);
      expect(stops.map((x) => x[1]).slice(0, 3)).toEqual(['Away', 'Walk on', 'Come by, easy']);
      expect(s.waiting).toBe(false);
      expect(p.state).toBe('exact');
      expect(p.endedAt).toBe(recording.fingerprint);
      const cmds = (list: typeof recording.log.inputs) => list.filter((i) => i[1] !== 'finish'); // (the player gives the F key's end from inside the last tick)
      expect(cmds(s.runLog().inputs)).toEqual(cmds(recording.log.inputs)); // each on its own tick
    }
  });

  it('lets go of its stop when the dog is taken, and when the stops are switched off', () => {
    const { recording } = played('pasture', 4, true);
    const s = new Session('pasture', 1, true);
    let p = new Playback(s, recording, undefined, true);
    p.start();
    p.open();
    expect(p.pending?.[2]).toBe('away'); // the first command, on the first tick, behind the page's that'll do
    s.issue('walk_on'); // the player's press
    expect(p.state).toBe('taken');
    expect(p.pending).toBeNull();
    expect(s.waiting).toBe(false);
    s.runTicks(5);
    expect(s.runTick).toBe(5);

    p = new Playback(s, recording, undefined, true);
    p.start();
    expect(s.waiting).toBe(true);
    p.stops = false; // watched as a plain replay from here
    expect(s.waiting).toBe(false);
    s.runTicks(recording.log.ticks + 5);
    expect(p.state).toBe('exact');
  });
});

describe('a moment of a recorded game watched as a demo or a tutorial', () => {
  /** The demo handler's first `ticks` of a game, as a recording. */
  function handled(mode: 'standoff' | 'bell', seed: number, ticks: number): Recording {
    const s = new Session(mode, seed, true);
    s.setDemo(true);
    s.runTicks(ticks);
    if (!s.lastRun) s.finishRun();
    return recordingOf(s.lastRun!);
  }

  /** Watch it with stops, answering each: what it stopped at, in order. */
  function watch(recording: Recording, moments: Moments = 'all'): { p: Playback; stops: { what: string; repeat: boolean; lesson: string }[] } {
    const s = new Session('pasture', 1, true);
    const p = new Playback(s, recording, undefined, true);
    p.moments = moments;
    expect(p.start()).toBeNull();
    p.open();
    const stops: { what: string; repeat: boolean; lesson: string }[] = [];
    for (let guard = 0; p.state === 'playing' && guard < 100000; guard++) {
      if (p.moment) {
        expect(s.waiting).toBe(true);
        expect(p.pending).toBeNull(); // a moment is answered before the command of the next tick is put up
        const tick = s.runTick;
        const before = JSON.stringify(s.bodies());
        s.runTicks(20);
        expect(s.runTick).toBe(tick);
        expect(JSON.stringify(s.bodies())).toBe(before);
        const kind = (s.sim.sheep as { kind: string }[])[p.moment.sheep]!.kind;
        if (p.moment.kind !== 'bull') expect(kind).toBe(p.moment.of);
        stops.push({ what: `${p.moment.kind}:${p.moment.of}`, repeat: p.repeat, lesson: momentLesson(s.sim, p.moment).name });
        p.ack();
      } else if (p.pending) {
        stops.push({ what: inputKey(p.pending), repeat: p.repeat, lesson: '' });
        p.ack();
      } else s.runTicks(5);
    }
    return { p, stops };
  }

  it('stops before each ram stand-off, and never for a special sheep that only comes near the dog', () => {
    const recording = handled('standoff', 3, 60 * 60);
    const { p, stops } = watch(recording);
    expect(p.state).toBe('exact'); // the stops change nothing of the game
    expect(p.endedAt).toBe(recording.fingerprint);
    const whats = stops.map((x) => x.what);
    expect(whats.filter((w) => w.includes(':') && w !== 'confront:ram' && w !== 'bull:bull')).toEqual([]); // a flock of rams, and no stop to say what a ram is
    const offs = stops.filter((x) => x.what === 'confront:ram');
    expect(offs.length).toBeGreaterThan(1);
    expect(offs[0]!.lesson).toBe('Stand-off');
    expect(offs.map((x) => x.repeat)).toEqual(offs.map((_, i) => i > 0)); // the first is explained in full, the rest say only why
  });

  it('watched as a tutorial, stops at the commands and the confrontations only', () => {
    const recording = handled('standoff', 3, 60 * 60);
    const demo = watch(recording);
    const { p, stops } = watch(recording, 'confront');
    expect(p.state).toBe('exact');
    expect(stops.filter((x) => x.what.startsWith('confront:')).length).toBeGreaterThan(1);
    expect(stops.filter((x) => x.what.startsWith('bull:'))).toEqual([]); // no bull
    expect(stops.map((x) => x.what)).toEqual(demo.stops.filter((x) => !x.what.startsWith('bull:')).map((x) => x.what)); // the demo's, but for those
  });

  it('a tutorial on a tutorials\' board stops at its strike, after the command that cost it and before the next, and says why it is bad', () => {
    for (const id of ['tutorial-easy-does-it', 'tutorial-easy-does-it-wide']) {
      const recording = RECORDINGS.find((r) => r.id === id)!;
      const s = new Session('pasture', 1, recording.log.upright);
      const p = new Playback(s, recording, undefined, true);
      p.moments = 'confront'; // as a tutorial is watched (src/ui/replay.ts `MOMENTS`)
      expect(p.start()).toBeNull();
      p.open();
      const stops: string[] = [];
      const calm: number[] = [];
      for (let guard = 0; p.state === 'playing' && guard < 100000; guard++) {
        const run = s.sim.run as { strikes: number; panics: number };
        if (p.moment) {
          expect([p.moment.kind, run.strikes]).toEqual(['strike', 1]);
          const lesson = momentLesson(s.sim, p.moment);
          expect(lesson.name).toBe('Strike');
          expect(lesson.means).toContain('That is bad');
          expect(lesson.why).toBe('He went by them at full pace, close in. You want the flock to stay calm. Slow him down with Easy before he gets to sheep.');
          stops.push('strike');
          p.ack();
        } else if (p.pending) {
          stops.push(lessonFor(s.sim, p.pending).name);
          if (stops.length > 2) calm.push(run.panics);
          p.ack();
        } else s.runTicks(5);
      }
      expect(stops, id).toEqual(['Come by', 'strike', 'Come by, easy', 'Stay there', 'Walk on']);
      expect(calm[1], id).toBe(calm[0]); // from the easy to the walk on, round the second group, not one sheep panics
      expect((s.sim.run as { strikes: number }).strikes, id).toBe(1); // and no strike after the first group's
      expect(p.state, id).toBe('exact'); // the stop changes nothing of the game
    }
  });

  it('Nip and Tuck: a stop at each command and none for the stand-off itself: the come by, the heel nip, and the commands that take them out', () => {
    for (const id of ['tutorial-nip-and-tuck', 'tutorial-nip-and-tuck-wide']) {
      const recording = RECORDINGS.find((r) => r.id === id)!;
      const s = new Session('pasture', 1, recording.log.upright);
      const p = new Playback(s, recording, undefined, true);
      p.moments = 'confront';
      expect(p.start()).toBeNull();
      p.open();
      const stops: string[] = [];
      for (let guard = 0; p.state === 'playing' && guard < 100000; guard++) {
        if (p.moment) {
          stops.push(momentLesson(s.sim, p.moment).name);
          p.ack();
        } else if (p.pending) {
          stops.push(lessonFor(s.sim, p.pending).name);
          p.ack();
        } else s.runTicks(5);
      }
      // no stop of its own for the stand-off (owner 2026-11-30): the heel nip's stop says what it is, one popup and no `ok`
      expect(stops, id).toEqual(['Come by', 'Heel nip', 'Come by', 'Walk on']);
      expect(lessonFor(s.sim, [0, 'nip']).means, id).toContain('Too early and he stamps or trots off'); // what the stand-off's own stop said
      expect((s.sim.run as { strikes: number }).strikes, id).toBe(0);
      expect(p.state, id).toBe('exact');
    }
  });

  it('Bull Stuff: come by, easy, come by, easy, no walk on, then one stop where a bull turns his first sheep aside, and no stop at a strike', () => {
    for (const id of ['tutorial-bull-stuff', 'tutorial-bull-stuff-wide']) {
      const recording = RECORDINGS.find((r) => r.id === id)!;
      const s = new Session('pasture', 1, recording.log.upright);
      const p = new Playback(s, recording, undefined, true);
      p.moments = 'confront'; // as a tutorial is watched
      expect(p.start()).toBeNull();
      p.open();
      const stops: string[] = [];
      for (let guard = 0; p.state === 'playing' && guard < 100000; guard++) {
        if (p.moment) {
          stops.push(p.moment.kind);
          p.ack();
        } else if (p.pending) {
          stops.push(lessonFor(s.sim, p.pending).name);
          p.ack();
        } else s.runTicks(5);
      }
      expect(stops, id).toEqual(['Come by', 'Come by, easy', 'Come by', 'Come by, easy', 'bull']); // the bull is met after the last command, not before it (the page ends the tutorial there: src/ui/replay.ts)
      expect((s.sim.run as { strikes: number }).strikes, id).toBe(0);
      expect(p.state, id).toBe('exact');
    }
  });

  it('with no stops at moments, stops at the commands only', () => {
    const recording = handled('standoff', 3, 60 * 60);
    const demo = watch(recording);
    const { p, stops } = watch(recording, 'none');
    expect(p.state).toBe('exact');
    expect(stops.length).toBeGreaterThan(0);
    expect(stops.filter((x) => x.what.includes(':'))).toEqual([]); // no special sheep, no stand-off
    expect(stops.map((x) => x.what)).toEqual(demo.stops.filter((x) => !x.what.includes(':')).map((x) => x.what)); // the demo's commands, all of them
  });

  it('lets go of a moment when the stops at moments are switched off', () => {
    const s = new Session('pasture', 1, true);
    const p = new Playback(s, handled('standoff', 3, 60 * 60), undefined, true);
    expect(p.start()).toBeNull();
    p.open();
    for (let guard = 0; !p.moment && p.state === 'playing' && guard < 100000; guard++) {
      if (p.pending) p.ack();
      else s.runTicks(5);
    }
    expect(p.moment).not.toBeNull();
    p.moments = 'none'; // (the first moment of this game is a stand-off)
    expect(p.moment).toBeNull();
  });

  it('says nothing of what a special sheep is worth', () => {
    const s = new Session('pasture', 1, true);
    for (const of of ['ram', 'bell']) {
      const l = momentLesson(s.sim, { kind: 'confront', sheep: 0, of });
      expect(`${l.means} ${l.why}`).not.toMatch(/worth|times an ordinary|×|\d/);
    }
  });

  it('stops before the bellwether faces the dog', () => {
    // a dog walked straight on to a flock of bellwethers gets right up to one
    const s0 = new Session('bell', 3, true);
    s0.issue('walk_on');
    s0.runTicks(60 * 40);
    s0.finishRun();
    const { p, stops } = watch(recordingOf(s0.lastRun!));
    expect(p.state).toBe('exact');
    const whats = stops.map((x) => x.what);
    expect(whats).toContain('confront:bell');
    expect(stops.find((x) => x.what === 'confront:bell')!.lesson).toBe('Bellwether: face to face');
  });

  it('introduces the bull once, when he first turns a sheep aside', () => {
    // seed 23: a pasture with a bull the demo handler's flock comes up against inside five seconds
    const s0 = new Session('pasture', 23, true);
    expect((s0.sim.bulls as unknown[]).length).toBeGreaterThan(0);
    s0.setDemo(true);
    s0.runTicks(400);
    s0.finishRun();
    const found = recordingOf(s0.lastRun!);
    const { p, stops } = watch(found);
    expect(p.state).toBe('exact');
    expect(stops.filter((x) => x.what === 'bull:bull').map((x) => x.lesson)).toEqual(['Bull']);
  });

  it('says a command in full the first time and only why after that', () => {
    const { stops } = watch(handled('bell', 3, 60 * 40));
    const cmds = stops.filter((x) => !x.what.includes(':'));
    expect(cmds.length).toBeGreaterThan(3);
    const seen = new Set<string>();
    for (const c of cmds) {
      expect(c.repeat).toBe(seen.has(c.what));
      seen.add(c.what);
    }
    expect(cmds.some((c) => c.repeat)).toBe(true);
  });

  it('is not stopped at when the game is watched as a replay', () => {
    const recording = handled('standoff', 3, 60 * 20);
    const s = new Session('pasture', 1, true);
    const p = new Playback(s, recording);
    p.start();
    s.runTicks(recording.log.ticks);
    expect(p.state).toBe('exact');
  });
});

describe('what a stop says', () => {
  it('names the command, what it means and a reason read from the game as it stands', () => {
    const s = new Session('competition', 5, true);
    s.setDemo(true);
    const seen = new Map<string, string>();
    let last = 0;
    for (let i = 0; i < 60 * 80 && !s.sim.run.finished; i++) {
      const before = s.sim;
      const inputs = s.runLog().inputs;
      for (const input of inputs.slice(last)) {
        const l = lessonFor(before, input);
        expect(l.means.length).toBeGreaterThan(20);
        expect(l.why.length).toBeGreaterThan(20);
        expect(l.means + l.why).not.toMatch(/\d+\s*°|\d+ ?px|\(. for /); // plain words: no angles, distances or key letters
        expect(l.keys).toMatch(/^(⇧|⌥)?[←→↑↓⏎]$/);
        seen.set(l.name, l.why);
      }
      last = inputs.length;
      s.runTicks(1);
    }
    expect([...seen.keys()]).toEqual(expect.arrayContaining(['Walk on', 'Lie down']));
    expect([...seen.values()].join(' ')).toMatch(/gate \d|the gate out/);
    const r = readField(s.sim);
    expect(r.what).toBe('the gate out');
    expect(Number.isFinite(r.off) && Number.isFinite(r.spread)).toBe(true);
  });

  it('knows the press that gives a command on either pad', () => {
    expect(pressesFor([0, 'cmd', 'away'], { command: 'walk_on' })).toEqual(['away']);
    expect(pressesFor([0, 'cmd', 'come_by', { easy: true }], { command: 'come_by' })).toEqual(['come_by_easy', 'easy', 'come_by']);
    expect(pressesFor([0, 'cmd', 'come_by', { easy: true }], { command: 'walk_on' })).toEqual(['come_by_easy', 'come_by']);
    expect(pressesFor([0, 'cmd', 'lie_down', { side: 1 }], { command: 'away' })).toEqual(['lie_down_right', 'lie_down']);
    expect(pressesFor([0, 'cmd', 'come_by', { easy: true }], { command: 'lie_down', lieSide: -1 })).toEqual(['come_by_easy', 'easy', 'come_by']);
    expect(pressesFor([0, 'cmd', 'steady'], { command: 'easy' })).toEqual(['steady', 'easy']);
    expect(pressesFor([0, 'takeThese', 1], { command: 'easy' })).toEqual(['takeThose']);
    expect(pressesFor([0, 'nip'], { command: 'easy' })).toEqual(['nip']);
  });
});
