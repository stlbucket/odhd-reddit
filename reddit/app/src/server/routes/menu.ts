import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { ensureTodaysPost } from '../core/post';

/** The moderator's "Post today's now" (reddit/docs/plan.md, M2): makes the day's post, or opens the one there is. */
export const menu = new Hono();

menu.post('/new-day', async (c) => {
  try {
    const r = await ensureTodaysPost('menu');
    if (r.kind === 'busy') {
      return c.json<UiResponse>(
        { showToast: `Day #${r.daily.day} is being posted right now` },
        200
      );
    }
    const navigateTo = `https://reddit.com/r/${context.subredditName}/comments/${r.postId}`;
    return c.json<UiResponse>(
      r.kind === 'already'
        ? { navigateTo, showToast: `Day #${r.daily.day} is already posted` }
        : { navigateTo },
      200
    );
  } catch (error) {
    console.error(`[day] menu: the day's post was not made: ${error}`);
    return c.json<UiResponse>(
      { showToast: "Today's post could not be made" },
      400
    );
  }
});
