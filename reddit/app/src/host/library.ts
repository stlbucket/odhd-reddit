import type { BoardRow, LibraryBoard, LibraryBody, LibraryStanding, LibraryStandings, RunPlaced } from '../../../../src/game/day-run';
import type { RunLog } from '../../../../src/game/runlog';
import { parseLog } from './board';

/**
 * The library's boards on Reddit (reddit/docs/plan.md, M21; the game's src/ui/host.ts `libraryStandings`,
 * `libraryBoard`, `libraryStart`, `libraryCheckpoint`, `libraryEnd`): each asks this app's server
 * (src/server/routes/library.ts). None of them throws, and none keeps the game waiting: an answer of another shape
 * is no answer, and a start that fails means the run is practice.
 */
export const LIBRARY_URL = '/api/library';
export const LIBRARY_BOARD_URL = '/api/library/board';
export const LIBRARY_START_URL = '/api/library/start';
export const LIBRARY_CHECKPOINT_URL = '/api/library/checkpoint';
export const LIBRARY_RUN_URL = '/api/library/run';

type Init = { cache?: 'no-store'; method?: 'POST'; headers?: Record<string, string>; body?: string; keepalive?: boolean };
type Fetcher = (url: string, init: Init) => Promise<{ ok: boolean; json(): Promise<unknown> }>;
const fetchIt: Fetcher = (url, init) => fetch(url, init);
const post = (body: unknown, keepalive = false): Init => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
  ...(keepalive ? { keepalive } : {}),
});

const whole = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

function parseStanding(s: unknown): LibraryStanding | null {
  if (s === null || typeof s !== 'object') return null;
  const { today, score, rank, of, leader, you } = s as Record<string, unknown>;
  if (typeof today !== 'boolean' || !whole(of)) return null;
  return { today, score: whole(score) ? score : null, rank: whole(rank) ? rank : null, of, leader: parseRow(leader), you: parseRow(you) };
}

/** The player's standing on every game. `fresh`: this page has only just loaded and no run of its own is under way. */
export async function libraryStandings(fresh: boolean, fetcher: Fetcher = fetchIt): Promise<LibraryStandings | null> {
  try {
    const res = await fetcher(fresh ? `${LIBRARY_URL}?fresh=1` : LIBRARY_URL, { cache: 'no-store' });
    if (!res.ok) return null;
    const body = (await res.json()) as { standings?: unknown } | null;
    const s = body !== null && typeof body === 'object' ? body.standings : null;
    if (s === null || typeof s !== 'object') return null;
    const { loggedOut, games } = s as Record<string, unknown>;
    if (typeof loggedOut !== 'boolean' || games === null || typeof games !== 'object') return null;
    const out: Record<string, LibraryStanding> = {};
    for (const [id, g] of Object.entries(games)) {
      const standing = parseStanding(g);
      if (standing) out[id] = standing;
    }
    return { loggedOut, games: out };
  } catch {
    return null;
  }
}

function parseRow(row: unknown): BoardRow | null {
  if (row === null || typeof row !== 'object') return null;
  const r = row as Record<string, unknown>;
  if (typeof r.rank !== 'number' || typeof r.score !== 'number' || typeof r.username !== 'string') return null;
  return {
    rank: r.rank,
    username: r.username,
    title: typeof r.title === 'string' ? r.title : '',
    score: r.score,
    ticks: typeof r.ticks === 'number' ? r.ticks : 0,
    verified: r.verified === true,
    you: r.you === true,
  };
}

/** One game's board, or null for anything but a well-formed board of the game asked for. */
export async function libraryBoard(game: string, top?: number, fetcher: Fetcher = fetchIt): Promise<LibraryBoard | null> {
  try {
    const res = await fetcher(`${LIBRARY_BOARD_URL}?game=${encodeURIComponent(game)}${top === undefined ? '' : `&top=${top}`}`, { cache: 'no-store' });
    if (!res.ok) return null;
    const body = (await res.json()) as { board?: unknown } | null;
    const b = body !== null && typeof body === 'object' ? body.board : null;
    if (b === null || typeof b !== 'object') return null;
    const { game: g, of, top: best, you } = b as Record<string, unknown>;
    if (g !== game || typeof of !== 'number' || !Array.isArray(best)) return null;
    const rows = best.map(parseRow);
    if (rows.some((r) => r === null)) return null;
    return { game, of, top: rows as BoardRow[], you: parseRow(you) };
  } catch {
    return null;
  }
}

/** The log of the run at `rank` of a game's board, to be watched (plan S2; the game's host.ts `boardRun`), or null. */
export async function libraryRun(game: string, rank: number, username: string, fetcher: Fetcher = fetchIt): Promise<RunLog | null> {
  try {
    const res = await fetcher(`${LIBRARY_BOARD_URL}/run?game=${encodeURIComponent(game)}&rank=${rank}&name=${encodeURIComponent(username)}`, { cache: 'no-store' });
    return res.ok ? parseLog(await res.json()) : null;
  } catch {
    return null;
  }
}

/** Spend today's scored run on a game. True only on the server's plain yes. */
export async function libraryStart(game: string, fetcher: Fetcher = fetchIt): Promise<boolean> {
  try {
    const res = await fetcher(LIBRARY_START_URL, post({ game }));
    if (!res.ok) return false;
    const answer = (await res.json()) as { scored?: unknown } | null;
    return answer !== null && typeof answer === 'object' && answer.scored === true;
  } catch {
    return false;
  }
}

/** Store the run so far. `keepalive`: the request outlives a page that is being closed. Nothing is answered. */
export function libraryCheckpoint(game: string, log: RunLog, fetcher: Fetcher = fetchIt): void {
  const body: LibraryBody = { game, log };
  void fetcher(LIBRARY_CHECKPOINT_URL, post(body, true)).catch(() => {});
}

/** Hand in the finished run. Its place on the board, or null when the server gave no answer of that shape. */
export async function libraryEnd(game: string, log: RunLog, fetcher: Fetcher = fetchIt): Promise<RunPlaced | null> {
  try {
    const body: LibraryBody = { game, log };
    const res = await fetcher(LIBRARY_RUN_URL, post(body, true));
    const answer = (await res.json()) as RunPlaced | null;
    return answer !== null && typeof answer === 'object' && typeof answer.scored === 'boolean' ? answer : null;
  } catch {
    return null;
  }
}
