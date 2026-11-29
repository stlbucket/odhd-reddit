/// <reference types="vite/client" />
import { libGames, type LibGame } from './library';
import type { RunLog } from './sim';
import list from '../../../../../src/game/recordings/index.json';

/**
 * The library games that have a board (plan M21): read from the recorded games shipped with the game, the same files
 * the page's library lists (src/game/recordings/, one JSON file each), so a recorded game added there has its board
 * with the next upload and nothing is written twice. Vite lays the files in as the server is built.
 * A tutorial (the list's difficulty `tutorial`) is not in the library and has no board.
 */
const FILES = import.meta.glob<{ log: RunLog }>(
  ['../../../../../src/game/recordings/*.json', '!../../../../../src/game/recordings/index.json'],
  { eager: true, import: 'default' }
);

const TUTORIALS = new Set((list as { id: string; difficulty?: string }[]).filter((e) => e.difficulty === 'tutorial').map((e) => e.id));

export const LIB_GAMES: readonly LibGame[] = libGames(
  Object.entries(FILES)
    .map(([path, r]) => ({ id: path.slice(path.lastIndexOf('/') + 1, -'.json'.length), log: r.log }))
    .filter((r) => !TUTORIALS.has(r.id))
);
