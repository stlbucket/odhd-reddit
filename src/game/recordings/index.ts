import { isDifficulty, type ListedRecording, type Recording } from '../recording';
import list from './index.json';

/**
 * The recorded games shipped with the game (issue #46), in the order of `index.json`, which also gives each its title and its
 * difficulty (easy, medium or difficult).
 * One JSON file each, written by `pnpm recording:add` (scripts/recording.mjs), which refuses a block that does not
 * replay to its own score and fingerprint; `recordings.test.ts` replays every one of them on each `pnpm check`.
 * A change of `SIM_VERSION` (runlog.ts) makes them all unplayable: the commit that bumps it deletes them, and says how
 * many were a person's and are lost. The page loads this module only when replay mode is turned on (src/ui/replay.ts),
 * so the recordings are a chunk of their own and not in the main script.
 */
export const FILES = import.meta.glob<Recording>(['./*.json', '!./index.json'], { eager: true, import: 'default' });

export const RECORDINGS: ListedRecording[] = (list as { id: string; title: string; difficulty?: string }[]).map(({ id, title, difficulty }) => ({ ...FILES[`./${id}.json`]!, id, title, ...(isDifficulty(difficulty) ? { difficulty } : {}) }));
