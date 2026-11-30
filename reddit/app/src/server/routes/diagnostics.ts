import { Hono } from 'hono';
import { context, reddit, settings } from '@devvit/web/server';
import {
  DIAGNOSTICS_SETTING,
  isAllowed,
  parseHandles,
  type DiagnosticsAllowed,
} from '../../shared/allow-list';

/**
 * GET /api/diagnostics/allowed (issue #46): may this player see the game's diagnostics menu, and with it replay mode?
 * Yes only when their handle is in the subreddit setting `diagnosticsUsers` (devvit.json), which the subreddit's
 * moderators edit on the app's Install Settings page: no handle is in the code. A player who is not logged in, an
 * empty list and anything that goes wrong all answer no.
 *
 * This decides what the page SHOWS. It is not security: the page's code runs on the player's device and can be
 * changed there, and nothing the menu gives (a device report, a recording of one's own game) is worth guarding.
 * The answer also carries the installed app's version (`context.appVersion`), which the popup's report shows.
 * Never logs a handle or the list: only how many handles the list has and whether the player is logged in.
 */
export const diagnostics = new Hono();

diagnostics.get('/allowed', async (c) => {
  let allowed = false;
  try {
    const [list, username] = await Promise.all([
      settings.get(DIAGNOSTICS_SETTING),
      reddit.getCurrentUsername(),
    ]);
    allowed = isAllowed(list, username);
    // why a no, without a handle: how many are on the list, and whether the player is logged in
    console.info(
      `[diag] allow-list asked: ${parseHandles(list).length} on the list, player ${typeof username === 'string' && username !== '' ? 'logged in' : 'not logged in'}, ${allowed ? 'allowed' : 'not allowed'}`
    );
  } catch (error) {
    console.warn(
      `[diag] the allow-list could not be read, so the answer is no: ${error instanceof Error ? error.message : String(error)}`
    );
  }
  // the version of the app this subreddit has installed, for the popup's report (owner 2026-11-30)
  let version: string | undefined;
  try {
    const v: unknown = context.appVersion;
    if (typeof v === 'string' && v !== '') version = v;
  } catch {
    // no version to say
  }
  c.header('cache-control', 'no-store');
  return c.json<DiagnosticsAllowed>(version === undefined ? { allowed } : { allowed, version });
});
