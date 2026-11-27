import type { RunBody, RunPlaced, RunVerdict } from '../../../../src/game/day-run';
import type { RunLog } from '../../../../src/game/runlog';

/**
 * The day's scored run on Reddit (reddit/docs/plan.md, M5; the game's src/ui/host.ts `runStart`, `runCheckpoint`,
 * `runEnd`, `verifyRun`): each posts to this app's server (src/server/routes/run.ts). None of them throws, and none
 * keeps the game waiting: a request that fails means the run is practice, or a checkpoint is missed.
 */
export const START_URL = '/api/start';
export const CHECKPOINT_URL = '/api/checkpoint';
export const RUN_URL = '/api/run';
export const VERIFY_URL = '/api/verify';

type Init = { method: 'POST'; headers: Record<string, string>; body: string; keepalive?: boolean };
type Fetcher = (url: string, init: Init) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

const fetchIt: Fetcher = (url, init) => fetch(url, init);
const post = (body: unknown, keepalive = false): Init => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
  ...(keepalive ? { keepalive } : {}),
});

/** Spend the day's attempt. True only on the server's plain yes. */
export async function runStart(day: number, fetcher: Fetcher = fetchIt): Promise<boolean> {
  try {
    const res = await fetcher(START_URL, post({ day }));
    if (!res.ok) return false;
    const answer = (await res.json()) as { scored?: unknown } | null;
    return answer !== null && typeof answer === 'object' && answer.scored === true;
  } catch {
    return false;
  }
}

/** Store the run so far. `keepalive`: the request outlives a page that is being closed. Nothing is answered. */
export function runCheckpoint(day: number, log: RunLog, fetcher: Fetcher = fetchIt): void {
  const body: RunBody = { day, log };
  void fetcher(CHECKPOINT_URL, post(body, true)).catch(() => {});
}

/** Hand in the finished run. Its place on the board, or null when the server gave no answer of that shape. */
export async function runEnd(day: number, log: RunLog, fetcher: Fetcher = fetchIt): Promise<RunPlaced | null> {
  try {
    const body: RunBody = { day, log };
    const res = await fetcher(RUN_URL, post(body, true));
    const answer = (await res.json()) as RunPlaced | null;
    return answer !== null && typeof answer === 'object' && typeof answer.scored === 'boolean' ? answer : null;
  } catch {
    return null;
  }
}

/** `verify a run`: the server replays one stored run, which can take as long as 26 s. */
export async function verifyRun(day: number, username: string, fetcher: Fetcher = fetchIt): Promise<RunVerdict> {
  try {
    const res = await fetcher(VERIFY_URL, post({ day, username }));
    const answer = (await res.json()) as RunVerdict | null;
    if (answer !== null && typeof answer === 'object' && typeof answer.ok === 'boolean') return answer;
    return { ok: false, reason: 'no-answer', message: 'the server gave no verdict' };
  } catch (error) {
    return { ok: false, reason: 'no-answer', message: `no answer from the server: ${error instanceof Error ? error.message : String(error)}` };
  }
}
