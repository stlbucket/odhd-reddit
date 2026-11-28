// The post as it sits in the feed (inline; reddit/docs/plan.md, M8): the name, which day's game this post is, the
// game's card (Play, or what the day's run came to and Practice), the streak, the day's best three and who made it.
// Play opens the game in expanded mode, which goes straight to the day's Pasture: there is no start menu on Reddit
// (M10). This file is only Reddit's end of it; the page is splash-page.ts.
import { context, requestExpandedMode } from '@devvit/web/client';
import { mountSplash } from './splash-page';

// the day is the post's own, read from its data (written when the post was made: server/core/post.ts), not today's
let postData: unknown = null;
try {
  postData = context.postData;
} catch (error) {
  console.warn('[splash] the post carries no day that can be read:', error);
}

void mountSplash(document, {
  postData,
  open: (event) => requestExpandedMode(event, 'game'),
  openBoard: (event) => requestExpandedMode(event, 'leaderboard'),
});
