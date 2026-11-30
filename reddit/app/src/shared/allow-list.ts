/**
 * The allow-list of the diagnostics menu (issue #46): the handles in the subreddit setting `diagnosticsUsers`
 * (devvit.json), one text field, separated by commas or spaces. A handle is compared without regard to case and
 * without a leading `u/` or `/u/`. An empty list allows nobody, and neither does a player who is not logged in.
 * Pure: the server's route (server/routes/diagnostics.ts) reads the setting and the player's handle and asks here.
 */
const bare = (handle: string): string =>
  handle
    .trim()
    .replace(/^\/?u\//i, '')
    .toLowerCase();

/** The handles in the setting's text, as they are compared. */
export function parseHandles(text: unknown): string[] {
  if (typeof text !== 'string') return [];
  return text
    .split(/[\s,;]+/)
    .map(bare)
    .filter((h) => h !== '');
}

/** `username` (the logged-in player's handle, or nothing) is on the list. */
export function isAllowed(list: unknown, username: unknown): boolean {
  if (typeof username !== 'string') return false;
  const name = bare(username);
  return name !== '' && parseHandles(list).includes(name);
}

/** What GET /api/diagnostics/allowed answers: may the player see diagnostics, and the version of the app that is installed (`0.0.100`), for the popup's report. */
export type DiagnosticsAllowed = { allowed: boolean; version?: string };
export const DIAGNOSTICS_URL = '/api/diagnostics/allowed';
/** The subreddit setting's key in devvit.json. */
export const DIAGNOSTICS_SETTING = 'diagnosticsUsers';
