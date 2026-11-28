import { Hono } from 'hono';
import { context, redis } from '@devvit/web/server';
import { savedOf, saveSettings, type SaveAnswer } from '../core/settings';
import type { Saved } from '../core/sim';

/**
 * The settings and "seen it" flags kept for the asking player (reddit/docs/plan.md, M15; ../core/settings.ts decides).
 *
 * GET /api/settings: `{ settings: { key: value } }`, `{}` when nothing is kept yet; `{ settings: null }` for a player
 * who is not logged in, or when it could not be read. It takes no parameters.
 * POST /api/settings, body `{ settings: { key: value } }`: keeps those entries over what is there, and answers
 * `{ ok: true, saved: n }`, or `{ ok: false, reason }` (`logged-out`, `body`, `error`).
 * Never logs a handle, a user id or a value.
 */
export const settings = new Hono();

type SaveReply = SaveAnswer | { ok: false; reason: 'logged-out' | 'error' };

settings.get('/settings', async (c) => {
  c.header('cache-control', 'no-store');
  try {
    const userId = context.userId;
    if (!userId) return c.json<{ settings: Saved | null }>({ settings: null });
    const kept = await savedOf(redis, userId);
    console.info(`[settings] asked: ${Object.keys(kept).length} kept`);
    return c.json<{ settings: Saved | null }>({ settings: kept });
  } catch (error) {
    console.error(
      `[settings] reading failed: ${error instanceof Error ? error.message : String(error)}`
    );
    return c.json<{ settings: Saved | null }>({ settings: null }, 500);
  }
});

settings.post('/settings', async (c) => {
  c.header('cache-control', 'no-store');
  try {
    const userId = context.userId;
    if (!userId) return c.json<SaveReply>({ ok: false, reason: 'logged-out' });
    const body: unknown = await c.req.json().catch(() => null);
    const answer = await saveSettings(redis, userId, body);
    console.info(
      answer.ok ? `[settings] ${answer.saved} kept` : `[settings] not kept: ${answer.reason}`
    );
    return c.json<SaveReply>(answer, answer.ok ? 200 : 400);
  } catch (error) {
    console.error(
      `[settings] saving failed: ${error instanceof Error ? error.message : String(error)}`
    );
    return c.json<SaveReply>({ ok: false, reason: 'error' }, 500);
  }
});
