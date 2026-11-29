import type { Board, BoardRow } from '../../../../src/game/day-run';
import type { RunLog } from '../../../../src/game/runlog';

/**
 * The day's board on Reddit (reddit/docs/plan.md, M6; the game's src/ui/host.ts `board`): asked of this app's server
 * (src/server/routes/board.ts). Never throws: anything but a well-formed board of the day asked for is null, and the
 * page then shows no board.
 */
export const BOARD_URL = '/api/board';

type Fetcher = (url: string, init: { cache: 'no-store' }) => Promise<{ ok: boolean; json(): Promise<unknown> }>;
const fetchIt: Fetcher = (url, init) => fetch(url, init);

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

/** `best`: how many of the best runs are asked for, where not the server's usual five (`?top=10`: the trophy button's popup). */
export async function board(day: number, fetcher: Fetcher = fetchIt, best?: number): Promise<Board | null> {
  try {
    const res = await fetcher(best === undefined ? BOARD_URL : `${BOARD_URL}?top=${best}`, { cache: 'no-store' });
    if (!res.ok) return null;
    const body = (await res.json()) as { board?: unknown } | null;
    const b = body !== null && typeof body === 'object' ? body.board : null;
    if (b === null || typeof b !== 'object') return null;
    const { day: d, of, top, you } = b as Record<string, unknown>;
    if (d !== day || typeof of !== 'number' || !Array.isArray(top)) return null;
    const rows = top.map(parseRow);
    if (rows.some((r) => r === null)) return null;
    return { day, of, top: rows as BoardRow[], you: parseRow(you) };
  } catch {
    return null;
  }
}

/** A run's log as a server answers it (`{ log }`), or null for anything that is not one. */
export function parseLog(body: unknown): RunLog | null {
  const log = body !== null && typeof body === 'object' ? (body as { log?: unknown }).log : null;
  if (log === null || typeof log !== 'object') return null;
  const l = log as Partial<RunLog>;
  if (!Array.isArray(l.inputs) || typeof l.ticks !== 'number' || typeof l.seed !== 'number' || typeof l.mode !== 'string') return null;
  return l.claimed !== null && typeof l.claimed === 'object' ? (log as RunLog) : null;
}

/** The log of the run at `rank` of the day's board, to be watched (plan S2; the game's host.ts `boardRun`), or null. */
export async function boardRun(rank: number, username: string, fetcher: Fetcher = fetchIt): Promise<RunLog | null> {
  try {
    const res = await fetcher(`${BOARD_URL}/run?rank=${rank}&name=${encodeURIComponent(username)}`, { cache: 'no-store' });
    return res.ok ? parseLog(await res.json()) : null;
  } catch {
    return null;
  }
}
