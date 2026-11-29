import { replayFingerprint, replayRun, type RunLog, SIM_VERSION } from './runlog';
import type { KeptRun } from './session';

/**
 * A recorded game (issue #46): one run's log (runlog.ts) with the fingerprint of where the live game ended, as one
 * block of plain JSON. It is what the capture button copies (src/ui/replay.ts), what `pnpm recording:add` checks and
 * files under src/game/recordings/, and what the recorded-game player plays (playback.ts). Nothing in it says who
 * played or on what. Pure and DOM-free: it runs in Node.
 */
export interface Recording {
  kind: 'odhd-recording';
  log: RunLog;
  /** `fingerprintOf` the live game at its end: a replay of `log` must come to it. */
  fingerprint: string;
  /** Free text, never read by the game. */
  note: string;
  /** The name its player gave it in the capture popup: `pnpm recording:add` files it under this unless given `--title`. Not kept in the filed game (the index has the title). */
  title?: string;
  /** How hard its player said it is, in the capture popup: `pnpm recording:add` files it so unless given `--difficulty`. Not kept in the filed game (the index has it). */
  difficulty?: Difficulty;
}

/** A name as a recording carries it: one line, no longer than a dropdown shows. */
export const cleanTitle = (title: unknown): string => (typeof title === 'string' ? title.replace(/\s+/g, ' ').trim().slice(0, 80) : '');

/**
 * How hard a recorded game's course is, as the list says it (owner 2026-11-29): not part of its name, shown beside it.
 * `tutorial` is not a degree of it: it says the game is a tutorial, which keeps it out of the library and puts it in
 * the tutorials button's popup (src/ui/tutorials.ts).
 */
export const DIFFICULTIES = ['easy', 'medium', 'difficult', 'tutorial'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];
export const isDifficulty = (d: unknown): d is Difficulty => (DIFFICULTIES as readonly unknown[]).includes(d);
/** A recorded game that is a tutorial: listed by the tutorials button, never in the library. */
export const isTutorial = (r: { difficulty?: unknown }): boolean => r.difficulty === 'tutorial';

/** A recording as the list has it (src/game/recordings/index.json gives the title, the difficulty and the order). */
export interface ListedRecording extends Recording {
  id: string;
  title: string;
  /** From the capture popup or `--difficulty` when it is filed; a game with none says none. `tutorial`: it is a tutorial (`isTutorial`). */
  difficulty?: Difficulty;
}

export const RECORDING_KIND = 'odhd-recording';

/** Why a finished run cannot be a recording, in the words the capture button shows, or null when it can. */
export function whyNotRecorded(log: Pick<RunLog, 'fresh' | 'tuned'>): string | null {
  if (!log.fresh) return 'did not begin on a new sim'; // a guard: nothing in the game begins a run that way (session.ts)
  if (log.tuned) return 'was played on changed settings';
  return null;
}

export function recordingOf(run: KeptRun, note = '', title = '', difficulty: unknown = ''): Recording {
  const named = cleanTitle(title);
  return { kind: RECORDING_KIND, log: run.log, fingerprint: run.fingerprint, note, ...(named ? { title: named } : {}), ...(isDifficulty(difficulty) ? { difficulty } : {}) };
}

export type Checked = { ok: true; recording: Recording } | { ok: false; message: string };

/**
 * Read a pasted block and prove it: it must be a recording of this `SIM_VERSION` whose replay comes to the score it
 * claims and to its fingerprint. Text around the block (a console prefix, a chat's quoting) is ignored: the block is
 * taken from its first `{` to its last `}`.
 */
export function checkRecording(text: string): Checked {
  const from = text.indexOf('{');
  const to = text.lastIndexOf('}');
  if (from < 0 || to < from) return { ok: false, message: 'no recording found: the text has no { … } block' };
  let block: unknown;
  try {
    block = JSON.parse(text.slice(from, to + 1));
  } catch (error) {
    return { ok: false, message: `the block is not JSON (was it cut short?): ${error instanceof Error ? error.message : String(error)}` };
  }
  return checkBlock(block);
}

export function checkBlock(block: unknown): Checked {
  const b = block as Partial<Recording> | null;
  if (!b || typeof b !== 'object' || b.kind !== RECORDING_KIND) return { ok: false, message: `not a recording: "kind" is not "${RECORDING_KIND}"` };
  const log = b.log;
  if (!log || typeof log !== 'object' || !Array.isArray(log.inputs) || typeof log.ticks !== 'number' || !log.claimed || typeof log.claimed !== 'object') return { ok: false, message: 'not a recording: it has no run log' };
  if (typeof b.fingerprint !== 'string' || !/^[0-9a-f]{8}$/.test(b.fingerprint)) return { ok: false, message: 'not a recording: it has no fingerprint' };
  if (log.simVersion !== SIM_VERSION) return { ok: false, message: `recorded on sim version ${String(log.simVersion)}, this is version ${SIM_VERSION}: it cannot be played` };
  const replay = replayRun(log);
  if (!replay.ok) return { ok: false, message: `it does not replay: ${replay.message}` };
  if (!replay.matches) return { ok: false, message: `the replay scored ${replay.result.score} with ${replay.result.penned} out, the recording says ${String(log.claimed.score)} with ${String(log.claimed.penned)}` };
  const got = replayFingerprint(replay);
  if (got !== b.fingerprint) return { ok: false, message: `the replay ended at fingerprint ${got}, the recording says ${b.fingerprint}` };
  const named = cleanTitle(b.title);
  return { ok: true, recording: { kind: RECORDING_KIND, log, fingerprint: b.fingerprint, note: typeof b.note === 'string' ? b.note : '', ...(named ? { title: named } : {}), ...(isDifficulty(b.difficulty) ? { difficulty: b.difficulty } : {}) } };
}

/**
 * Whether a log's `i`th input is a command a demo or a tutorial stops at (playback.ts). Not the F key's end of the
 * run, which is no command, and not the that'll do the page itself gives as a game opens (app.ts `startMode`).
 */
export function isCommand(inputs: RunLog['inputs'], i: number): boolean {
  const input = inputs[i];
  if (!input || input[1] === 'finish') return false;
  return !(i === 0 && input[0] === 0 && input[1] === 'cmd' && input[2] === 'that_ll_do');
}

/** The tick of a log's first command, or -1 when it has none: how long the game runs before anything is asked of the dog. */
export function firstCommandAt(log: Pick<RunLog, 'inputs'>): number {
  for (let i = 0; i < log.inputs.length; i++) if (isCommand(log.inputs, i)) return log.inputs[i]![0];
  return -1;
}

/** The length of a recording as m:ss (60 ticks a second). */
export function lengthOf(ticks: number): string {
  const s = Math.round(ticks / 60);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
