import { describe, expect, it, vi } from 'vitest';
import { CHECKPOINT_TICKS, type RunPlaced } from '../game/day-run';
import { dailyCourse } from '../game/daily';
import { replayRun, type RunLog } from '../game/runlog';
import { Session } from '../game/session';
import { Playback } from '../game/playback';
import { RECORDINGS } from '../game/recordings';
import { DEFAULT_HOST } from './host';
import { DayGate, scoredDay } from './day-gate';
import { DayRunSender } from './day-run';
import { MODES } from '../game/modes';
import { MOMENTS, playable, tutorials } from './replay';
import { FIRST_TUTORIAL } from './welcome';

/** The day's scored run, from the page's side (reddit/docs/plan.md, M5): when the host is told what. */
const DAY = dailyCourse(4);
const settle = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

function setup(scored: boolean | Promise<boolean> = true) {
  const s = new Session('pasture', DAY.pasture.seed, true, DAY.pasture.sheep);
  s.issue('that_ll_do'); // the page's own, as the course is laid (app.ts `startMode`)
  const host = {
    runStart: vi.fn((_day: number) => Promise.resolve(scored)),
    runCheckpoint: vi.fn((_day: number, _log: RunLog) => {}),
    runEnd: vi.fn((_day: number, _log: RunLog) => Promise.resolve<RunPlaced | null>({ scored: true, rank: 1, of: 1 })),
  };
  let day: number | null = null; // held behind "ready?" until the player says so
  const sender = new DayRunSender(s, host, () => day);
  sender.frame(); // the page's frames run while the course is held, before any press
  const frames = (n: number) => {
    for (let i = 0; i < n; i++) {
      s.runTicks(1);
      sender.frame();
    }
  };
  return { s, host, sender, frames, release: () => (day = DAY.day), hold: () => (day = null) };
}

describe("the day's scored run", () => {
  it('is not begun by the course being laid, by time passing, or while it is held: only by the player\'s first input', async () => {
    const t = setup();
    t.sender.frame(); // held
    t.release();
    t.frames(120); // two seconds of watching the flock
    expect(t.host.runStart).not.toHaveBeenCalled();
    t.s.issue('away');
    t.frames(1);
    expect(t.host.runStart).toHaveBeenCalledTimes(1);
    expect(t.host.runStart).toHaveBeenCalledWith(DAY.day);
    t.s.issue('come_by');
    t.frames(30);
    expect(t.host.runStart).toHaveBeenCalledTimes(1); // once
    expect(t.sender.live).toBe(true);
    await settle();
  });

  it('stores the run so far every five seconds, and at once when the page is hidden', async () => {
    const t = setup();
    t.release();
    t.s.issue('away');
    t.frames(CHECKPOINT_TICKS - 1);
    await settle();
    expect(t.host.runCheckpoint).not.toHaveBeenCalled();
    t.frames(1);
    await settle();
    expect(t.host.runCheckpoint).toHaveBeenCalledTimes(1);
    const [day, log] = t.host.runCheckpoint.mock.calls[0]!;
    expect(day).toBe(DAY.day);
    expect(log.ticks).toBe(CHECKPOINT_TICKS);
    expect(log.claimed.finished).toBe(false);
    t.frames(CHECKPOINT_TICKS);
    await settle();
    expect(t.host.runCheckpoint).toHaveBeenCalledTimes(2);
    t.frames(17);
    t.sender.hidden();
    await settle();
    expect(t.host.runCheckpoint).toHaveBeenCalledTimes(3);
    expect(t.host.runCheckpoint.mock.calls[2]![1].ticks).toBe(CHECKPOINT_TICKS * 2 + 17);
  });

  it('hands in the finished run once, a log that replays to its own score', async () => {
    const t = setup();
    t.release();
    t.s.issue('away');
    t.frames(200);
    t.s.finishRun();
    t.sender.frame();
    t.frames(5);
    await settle();
    expect(t.host.runEnd).toHaveBeenCalledTimes(1);
    const [day, log] = t.host.runEnd.mock.calls[0]!;
    expect(day).toBe(DAY.day);
    expect(log.claimed.finished).toBe(true);
    expect(log.sheep).toBe(DAY.pasture.sheep);
    const replay = replayRun(log);
    expect(replay.ok && replay.matches).toBe(true);
    expect(t.sender.live).toBe(false);
    t.sender.hidden();
    await settle();
    expect(t.host.runCheckpoint).not.toHaveBeenCalled(); // nothing more once it has ended
  });

  it('a run ended by its very first input (F) is begun and handed in', async () => {
    const t = setup();
    t.release();
    t.frames(10);
    t.s.finishRun();
    t.sender.frame();
    await settle();
    expect(t.host.runStart).toHaveBeenCalledTimes(1);
    expect(t.host.runEnd).toHaveBeenCalledTimes(1);
  });

  it('sends nothing more when the server says the attempt is spent: the run is practice', async () => {
    const t = setup(false);
    t.release();
    t.s.issue('away');
    t.frames(CHECKPOINT_TICKS + 5);
    t.sender.hidden();
    t.s.finishRun();
    t.sender.frame();
    await settle();
    expect(t.host.runStart).toHaveBeenCalledTimes(1);
    expect(t.host.runCheckpoint).not.toHaveBeenCalled();
    expect(t.host.runEnd).not.toHaveBeenCalled();
  });

  it('a start that fails is practice too, and the game is never kept waiting for the answer', async () => {
    let answer: (yes: boolean) => void = () => {};
    const t = setup(new Promise<boolean>((done) => (answer = done)));
    t.release();
    t.s.issue('away');
    t.frames(CHECKPOINT_TICKS * 2); // the run plays on with the start unanswered
    expect(t.s.runTick).toBe(CHECKPOINT_TICKS * 2);
    expect(t.host.runCheckpoint).not.toHaveBeenCalled();
    answer(true); // …and what was held back goes once the server says yes
    await settle();
    expect(t.host.runCheckpoint).toHaveBeenCalledTimes(2);

    const failing = setup(Promise.reject(new Error('offline')));
    failing.release();
    failing.s.issue('away');
    failing.frames(10);
    failing.s.finishRun();
    failing.sender.frame();
    await settle();
    expect(failing.host.runEnd).not.toHaveBeenCalled();
  });

  it('a run that is not the day\'s (a tutorial, practice, the attempt spent) is never begun, whatever is pressed', async () => {
    const t = setup();
    t.s.issue('away');
    t.frames(400);
    t.s.finishRun();
    t.sender.frame();
    await settle();
    expect(t.host.runStart).not.toHaveBeenCalled();
    expect(t.host.runEnd).not.toHaveBeenCalled();
  });

  it('inputs given before the run is the player\'s do not begin it later', async () => {
    const t = setup();
    t.s.issue('away'); // a recorded game's, say
    t.frames(5);
    t.release();
    t.frames(60);
    expect(t.host.runStart).not.toHaveBeenCalled();
    t.s.issue('lie_down');
    t.frames(1);
    expect(t.host.runStart).toHaveBeenCalledTimes(1);
    await settle();
  });

  it('a new run after the scored one is a new story: nothing of it is sent as the day\'s', async () => {
    const t = setup();
    t.release();
    t.s.issue('away');
    t.frames(50);
    t.s.finishRun();
    t.sender.frame();
    await settle();
    t.hold(); // the day is done: the gate says no from here
    t.s.setMode('pasture', 99);
    t.s.issue('away');
    t.frames(CHECKPOINT_TICKS + 1);
    await settle();
    expect(t.host.runStart).toHaveBeenCalledTimes(1);
    expect(t.host.runCheckpoint).not.toHaveBeenCalled();
    expect(t.host.runEnd).toHaveBeenCalledTimes(1);
  });
});

/**
 * The first visit's tutorial (reddit/docs/plan.md, M12): the recorded game itself, played as the page plays it, with
 * the page's own rule for whose run is up (day-gate.ts `scoredDay`). It must never spend the day's scored attempt.
 */
describe("the first visit's tutorial never spends the day's attempt", () => {
  const upright = tutorials(RECORDINGS, true, ['pasture']); // Reddit's page, and the website's on a phone held upright

  function page() {
    const s = new Session('pasture', DAY.pasture.seed, true, DAY.pasture.sheep);
    s.issue('that_ll_do');
    const gate = new DayGate(null, true);
    gate.setDaily(DAY, false);
    const host = {
      runStart: vi.fn((_day: number) => Promise.resolve(true)),
      runCheckpoint: vi.fn((_day: number, _log: RunLog) => {}),
      runEnd: vi.fn((_day: number, _log: RunLog) => Promise.resolve<RunPlaced | null>({ scored: true, rank: 1, of: 1 })),
    };
    const t = { s, host, held: true, presses: 0 }; // the day's course is laid and held, as the page opens (app.ts `holdDay`)
    const sender = new DayRunSender(s, host, () => scoredDay(gate, { mode: s.mode, seed: s.seed, sheep: s.flock, playing: s.playing, playbackRun: s.playbackRun, run: s.sim.run }, t.held));
    sender.frame();
    /** `yes, play tutorial` (app.ts `firstTutorial`): the recorded game, stopping at each command. */
    const tutorial = (): Playback => {
      const game = upright.find((r) => r.id === FIRST_TUTORIAL)!;
      const p = new Playback(s, game, () => {}, true);
      p.moments = MOMENTS.tutorial;
      expect(p.start()).toBeNull();
      t.held = false; // nothing but the rule itself stands between the tutorial and the attempt
      sender.frame();
      return p;
    };
    /** Frames of the tutorial, the watcher answering each stop (`ok`, or the lit button), for `ticks` or to its end. */
    const watch = (p: Playback, ticks = Infinity): void => {
      const until = s.runTick + ticks;
      for (let i = 0; i < 100_000 && p.state === 'playing' && s.runTick < until; i++) {
        if (p.opening) p.open();
        else if (p.waiting) {
          if (p.pending) t.presses++;
          p.ack();
        } else s.runTicks(1);
        sender.frame();
      }
    };
    const frames = (n: number): void => {
      for (let i = 0; i < n; i++) {
        s.runTicks(1);
        sender.frame();
      }
    };
    const nothingSent = (): void => {
      expect(host.runStart).not.toHaveBeenCalled();
      expect(host.runCheckpoint).not.toHaveBeenCalled();
      expect(host.runEnd).not.toHaveBeenCalled();
    };
    return Object.assign(t, { gate, sender, tutorial, watch, frames, nothingSent });
  }

  it('is Tutorial - Away & Easy on the Training Paddock, on the upright page of Reddit and of the website, and the landscape page has its own', () => {
    expect(FIRST_TUTORIAL).toBe('tutorial-away-easy');
    const game = upright.find((r) => r.id === FIRST_TUTORIAL);
    expect(game?.title).toBe('Tutorial - Away & Easy');
    expect(game?.log.mode).toBe('tutorial');
    expect(game?.log.inputs.map((i) => i[2])).toEqual(['that_ll_do', 'away', 'stay_there', 'easy']); // away, stay there behind the flock, easy
    expect(tutorials(RECORDINGS, true, DEFAULT_HOST.modes).some((r) => r.id === FIRST_TUTORIAL)).toBe(true); // the website's own games
    expect(tutorials(RECORDINGS, false, DEFAULT_HOST.modes).map((r) => r.title)).toEqual(['Tutorial - Away & Easy', 'Tutorial - Come By & Walk On', 'Tutorial - Easy Does It', 'Tutorial - Nip and Tuck', 'Tutorial - Bull Stuff']);
    // the second (owner 2026-11-29), on the Training Field, each field its own: come by, stay there as the two groups close, walk on
    for (const field of [true, false]) {
      const second = tutorials(RECORDINGS, field, ['pasture'])[1];
      expect([second?.title, second?.log.mode]).toEqual(['Tutorial - Come By & Walk On', 'tutorial2']);
      expect(second?.log.inputs.map((i) => i[2])).toEqual(['that_ll_do', 'come_by', 'stay_there', 'walk_on']);
      expect([second?.log.claimed.won, second?.log.claimed.penned]).toEqual([true, 10]);
      // the third (owner 2026-11-29), on the Training Corners: come by at full pace, the arcade pad's Easy before the second group, stay there once round behind them, walk on two seconds later
      const third = tutorials(RECORDINGS, field, ['pasture'])[2];
      expect([third?.title, third?.log.mode]).toEqual(['Tutorial - Easy Does It', 'tutorial3']);
      expect(third?.log.inputs.map((i) => (i[1] === 'cmd' ? [i[2], i[3] ?? null] : i))).toEqual([['that_ll_do', null], ['come_by', null], ['come_by', { easy: true, pace: 1 }], ['stay_there', null], ['walk_on', null]]);
      expect([third?.log.claimed.won, third?.log.claimed.penned]).toEqual([true, 20]);
      // the fourth (owner 2026-11-30), on the Ram's Paddock: come by into the ram, the heel nip, come by again round behind them, walk on
      const fourth = tutorials(RECORDINGS, field, ['pasture'])[3];
      expect([fourth?.title, fourth?.log.mode]).toEqual(['Tutorial - Nip and Tuck', 'tutorial4']);
      expect(fourth?.log.inputs.map((i) => (i[1] === 'cmd' ? i[2] : i[1]))).toEqual(['that_ll_do', 'come_by', 'nip', 'come_by', 'walk_on']);
      expect([fourth?.log.claimed.won, fourth?.log.claimed.penned]).toEqual([true, 7]);
      // the fifth (owner 2026-11-30), on the Bulls' Field: come by, easy at the first group, come by again past its corner, easy at the second, no walk on;
      // the recording ends a few seconds after a bull turns a sheep aside, the game not played out
      const fifth = tutorials(RECORDINGS, field, ['pasture'])[4];
      expect([fifth?.title, fifth?.log.mode]).toEqual(['Tutorial - Bull Stuff', 'tutorial5']);
      expect(fifth?.log.inputs.map((i) => (i[1] === 'cmd' ? [i[2], !!i[3]?.easy] : i[1]))).toEqual([['that_ll_do', false], ['come_by', false], ['come_by', true], ['come_by', false], ['come_by', true]]);
      expect([fifth?.log.claimed.finished, fifth?.log.claimed.bust]).toEqual([false, false]);
    }
    expect(playable(RECORDINGS, true, MODES).some((r) => r.difficulty === 'tutorial')).toBe(false); // never in the library, whatever the host's games
  });

  it('watched to its end, every lit button pressed: nothing is told to the host, and the day is still to play', async () => {
    const t = page();
    const p = t.tutorial();
    t.watch(p);
    await settle();
    expect(p.state).toBe('exact'); // the recorded game, played whole
    expect(t.presses).toBeGreaterThan(0);
    expect(t.s.runTick).toBeGreaterThan(CHECKPOINT_TICKS); // long enough that a scored run would have been stored
    t.sender.hidden(); // and the page hidden on its result
    await settle();
    t.nothingSent();
    expect(t.gate.pending).toBe(true);
  });

  it('`take the dog` mid-way, and the game played on to its end by the player: still nothing', async () => {
    const t = page();
    const p = t.tutorial();
    t.watch(p, 200);
    expect(p.state).toBe('playing');
    t.s.stopPlayback(); // `take the dog`, answered yes (replay.ts `take`)
    expect(p.state).toBe('taken');
    t.s.issue('away'); // the player's own commands, on the recorded course
    t.frames(CHECKPOINT_TICKS + 10);
    t.s.issue('lie_down');
    t.frames(30);
    t.sender.hidden();
    t.s.finishRun();
    t.sender.frame();
    await settle();
    t.nothingSent();
    expect(t.gate.pending).toBe(true);
  });

  it("after it, `today's game` and `yes, play today's run`: the scored run begins at the player's first input and is handed in", async () => {
    const t = page();
    const p = t.tutorial();
    t.watch(p);
    t.s.setMode('pasture', DAY.pasture.seed, DAY.pasture.sheep); // `today's game` (app.ts `startDay`)
    t.s.issue('that_ll_do');
    t.held = true; // "ready to play today's run?"
    t.sender.frame();
    t.held = false; // yes
    t.frames(60);
    await settle();
    t.nothingSent();
    t.s.issue('away');
    t.frames(1);
    expect(t.host.runStart).toHaveBeenCalledTimes(1);
    expect(t.host.runStart).toHaveBeenCalledWith(DAY.day);
    t.frames(30);
    t.s.finishRun();
    t.sender.frame();
    await t.sender.sent;
    expect(t.host.runEnd).toHaveBeenCalledTimes(1);
    const log = t.host.runEnd.mock.calls[0]![1];
    expect(log.seed).toBe(DAY.pasture.seed); // the day's course, not the tutorial's
    expect(replayRun(log).ok).toBe(true);
  });
});
