import type { Board, RunPlaced } from '../game/day-run';

/**
 * What a strike was for, by the sim's `reason` (flock.ts `strike`): the one copy, for the banner during play
 * (score.ts) and for the result's cause of a bust (`bustCause`).
 */
export const STRIKE_WHY: Readonly<Record<string, string>> = {
  panic: 'the flock is panicking',
  slam: 'a sheep hit the fence',
  injury: 'a sheep is down',
  mortar: 'a sheep lost to a shell',
};

/**
 * A bust's cause in one line (plan M7; owner 2026-11-27), under BUST on the end overlay and in the "you have played
 * today's run" popup: `third strike: a sheep hit the fence`. A reason nobody has words for is a third strike all the same.
 */
export function bustCause(reason: string | null | undefined): string {
  const why = STRIKE_WHY[reason ?? ''];
  return why ? `third strike: ${why}` : 'third strike';
}

/** The reason of the strike that bust the run, among the sim's score events; null when none of them is one. */
export function bustReasonIn(events: readonly { kind?: string; bust?: boolean; reason?: string }[]): string | null {
  for (let i = events.length - 1; i >= 0; i--) {
    const ev = events[i]!;
    if (ev.kind === 'strike' && ev.bust) return ev.reason ?? '';
  }
  return null;
}

/**
 * The player's place on the day's board as the end overlay says it (plan M7): `today · 3 of 41`. Nothing for a
 * player with no place: a run of no points is on no board (plan M6).
 */
export function placeSaid(board: Board): string {
  return board.you ? `today · ${board.you.rank} of ${board.of}` : '';
}

/**
 * A scored run's place on its library game's board as the end overlay says it (plan M21): `all time · 3 of 41`, or
 * that a run of no points has none. Nothing for a run that was not scored (practice, or refused).
 */
export function libraryPlaceSaid(placed: RunPlaced | null): string {
  if (!placed?.scored) return '';
  return placed.rank ? `all time · ${placed.rank} of ${placed.of ?? placed.rank}` : 'all time · no points, so no place';
}
