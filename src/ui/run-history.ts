import { dayLabel } from '../game/daily';
import { type ListedRecording, RECORDING_KIND, whyNotRecorded } from '../game/recording';
import type { Mode } from '../game/modes';
import { SIM_VERSION } from '../game/runlog';
import type { KeptRun } from '../game/session';
import type { KV } from './records';

/**
 * THE PLAYER'S LAST GAMES (owner 2026-11-25): a first-in, first-out queue of the ten games last finished on this
 * device, each kept whole (its run log and the fingerprint of where it ended), so any of them can be watched again:
 * the popup of recorded games lists them when `replay` is chosen (replay.ts). Kept in the browser's storage and
 * nowhere else. A game that will not replay is not kept: one played on settings changed by hand, and one the demo
 * handler worked. A game of another `SIM_VERSION` would not replay either: it is dropped when the list is read.
 */
export const RUNS_KEY = 'sheep.runs.v1';
export const RUNS_MAX = 10;

export interface PlayedRun extends KeptRun {
  /** When it finished, in milliseconds since 1970. */
  at: number;
  /** It was the day's run of this day (src/ui/day-gate.ts): the list names it by its day. */
  day?: number;
}

const isRun = (r: unknown): r is PlayedRun => {
  const o = r as PlayedRun | null;
  return !!o && typeof o === 'object' && typeof o.at === 'number' && typeof o.fingerprint === 'string' && !!o.log && typeof o.log === 'object' && o.log.simVersion === SIM_VERSION && Array.isArray(o.log.inputs);
};

export class RunHistory {
  /** Read once: the page asks every frame. */
  private runs: PlayedRun[] | null = null;

  constructor(private readonly kv: KV | null) {}

  /** The games kept, the newest first. */
  list(): readonly PlayedRun[] {
    if (this.runs) return this.runs;
    try {
      const o = JSON.parse(this.kv?.getItem(RUNS_KEY) ?? 'null') as { v?: unknown; runs?: unknown } | null;
      this.runs = o && o.v === 1 && Array.isArray(o.runs) ? o.runs.filter(isRun).slice(0, RUNS_MAX) : [];
    } catch {
      this.runs = [];
    }
    return this.runs;
  }

  /** A game finished: it goes in at the head and the eleventh falls off the end. `day`: it was that day's run. False: it is not one to keep. */
  add(run: KeptRun, at: number, day: number | null = null): boolean {
    if (run.log.demo || whyNotRecorded(run.log)) return false;
    const runs = [{ log: run.log, fingerprint: run.fingerprint, at, ...(day === null ? {} : { day }) }, ...this.list()].slice(0, RUNS_MAX);
    try {
      this.kv?.setItem(RUNS_KEY, JSON.stringify({ v: 1, runs }));
    } catch {
      /* full or refused: the queue lives as long as the page does */
    }
    this.runs = runs;
    return true;
  }
}

/** A kept game's name in the list: the day's run by its day (`Day #1 · Fri 27 Nov · 1,200 pts`, owner 2026-11-27), any other by when it finished. */
export function runTitle(run: PlayedRun, when: (at: number) => string): string {
  const pts = `${run.log.claimed.score.toLocaleString('en-US')} pts`;
  return typeof run.day === 'number' ? `${dayLabel(run.day)} · ${pts}` : `Your game ${when(run.at)} · ${pts}`;
}

/** The kept games this page can play (its field, the host's games), as the popup lists them: `when` writes the time of one. */
export function listedRuns(runs: readonly PlayedRun[], upright: boolean, modes: readonly Mode[], when: (at: number) => string): ListedRecording[] {
  return runs
    .filter((r) => r.log.upright === upright && modes.includes(r.log.mode))
    .map((r) => ({ kind: RECORDING_KIND, log: r.log, fingerprint: r.fingerprint, note: '', id: `run-${r.at}`, title: runTitle(r, when) }));
}
