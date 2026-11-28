// The board page on Reddit (reddit/docs/plan.md, "the board page"): the entry point `leaderboard`, opened in expanded
// mode by the splash's `full board` (splash.ts). The day's best 25 runs and the player's own row, with no game code.
// This file is only Reddit's end of it; the page is leaderboard-page.ts.
import { context } from '@devvit/web/client';
import { mountBoardPage } from './leaderboard-page';

// the day is the post's own, read from its data (written when the post was made: server/core/post.ts), not today's
let postData: unknown = null;
try {
  postData = context.postData;
} catch (error) {
  console.warn('[board-page] the post carries no day that can be read:', error);
}

void mountBoardPage(document, { postData });
