import { dayLabel, type Daily } from '../game/daily';
import type { KV } from './records';

/** Where the last day whose run was finished on this device is kept (its day number). */
export const DAY_DONE_KEY = 'odhd.daily.done';

/** The daily game the gate is about: Pasture, the only daily there is (src/game/daily.ts `DAILY_GAMES`). */
const GAME = 'pasture';

/** What of a run says which course it was played on (a run log has these, and so has the session: `flock` there). */
export type CourseOf = { mode: string; seed: number; sheep?: number | null };

/**
 * The day's run comes first (reddit/docs/plan.md, M10; owner 2026-11-27; src/ui/host.ts `dayFirst`).
 *
 * `pending`: this host puts the day's run first, there is a day, and its run has not been finished on this device.
 * While it is, the page holds back whatever starts another game (app.ts `syncGate`); once the run is finished
 * (`finish`) the page is as it always was, for the rest of the day and across reloads.
 *
 * Whether the day's attempt is spent is the server's to say (plan M5; host.ts `dayRun`): one scored run a day, on every
 * device. Where no server says (the website's host, no answer in time) the page goes by what this device remembers,
 * the day's number: a courtesy then, and no rule. A visitor the server says is not logged in (plan M14) has no
 * attempt: nothing is held back from them (`setDaily`'s `practice`).
 */
export class DayGate {
  private daily: Daily | null = null;
  private done = false;
  private practice = false;

  constructor(
    private readonly kv: KV | null,
    /** The host's `dayFirst`: without it nothing is ever pending. */
    private readonly on: boolean,
  ) {}

  /**
   * The day's course, as the host gave it (null: there is no day, and nothing is held back), and whether the day's
   * attempt is spent, as the host's server says it (null: nobody says, and the device's own memory is asked).
   * `practice` (plan M14): the visitor is not logged in and has no attempt: nothing is ever held back, and nothing is
   * remembered on the device, so the day's run is still to come once they log in.
   */
  setDaily(daily: Daily | null, spent: boolean | null = null, practice = false): void {
    this.daily = daily;
    this.done = false;
    this.practice = practice && daily !== null;
    if (!daily || practice) return;
    if (spent !== null) {
      this.done = spent; // the server's word, whatever this device remembers
      if (spent) this.remember(daily.day);
      return;
    }
    try {
      this.done = this.kv?.getItem(DAY_DONE_KEY) === String(daily.day);
    } catch {
      /* storage refused: the day counts as not played */
    }
  }

  private remember(day: number): void {
    try {
      this.kv?.setItem(DAY_DONE_KEY, String(day));
    } catch {
      /* storage refused: done for this page load only */
    }
  }

  /** The day's number; null where there is no day. */
  get day(): number | null {
    return this.daily ? this.daily.day : null;
  }

  get pending(): boolean {
    return this.on && this.daily !== null && !this.done && !this.practice;
  }

  /** The day's name, as the splash has it (`Day #1 · Fri 27 Nov`); null where there is no day. */
  get label(): string | null {
    return this.daily ? dayLabel(this.daily.day) : null;
  }

  /** `course` is the day's: its game, its seed and its flock. */
  isDay(course: CourseOf): boolean {
    const d = this.daily;
    return d !== null && course.mode === GAME && course.seed === d[GAME].seed && course.sheep === d[GAME].sheep;
  }

  /** The day's run was finished. */
  finish(): void {
    if (!this.daily || this.done || this.practice) return;
    this.done = true;
    this.remember(this.daily.day);
  }
}

/** What the page holds back: nothing; or the day's run is being played; or it is still to come and another course (a tutorial) is up. */
export type GateState = 'open' | 'day' | 'before';

export function gateState(gate: DayGate, now: CourseOf, playing: boolean): GateState {
  if (!gate.pending) return 'open';
  return !playing && gate.isDay(now) ? 'day' : 'before';
}

/** The live game, as much of it as says whose run it is (session.ts). */
export interface RunOf extends CourseOf {
  /** A recorded game is giving the inputs. */
  playing: boolean;
  /** The run a recorded game was played into, and the run that is up: the same while a tutorial plays and after its dog is taken. */
  playbackRun: unknown;
  run: unknown;
}

/**
 * The day whose scored run the run that is up may begin (day-run.ts `DayRunSender`), or null: the day's course, its
 * run still to be finished, not held behind a popup (`held`), and not a recorded game's. A tutorial is a recorded game
 * (plan M12): it is nobody's run while it plays and after `take the dog`, so nothing pressed in it spends the attempt.
 */
export function scoredDay(gate: DayGate, now: RunOf, held: boolean): number | null {
  if (held || now.playbackRun === now.run) return null;
  return gateState(gate, now, now.playing) === 'day' ? gate.day : null;
}

export const GATE_WHY = {
  new: "new game: once today's run is finished",
  library: "library: once today's run is finished",
  tutorials: "tutorials: once today's run is finished",
  today: "play today's game",
};
