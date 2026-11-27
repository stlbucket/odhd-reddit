import { describe, expect, it, vi } from 'vitest';
import { CHECKPOINT_TICKS, type RunPlaced } from '../game/day-run';
import { dailyCourse } from '../game/daily';
import { replayRun, type RunLog } from '../game/runlog';
import { Session } from '../game/session';
import { DayRunSender } from './day-run';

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
