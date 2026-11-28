// The board page in `pnpm reddit:preview` (reddit/docs/plan.md, "the board page"): the same markup, style and page
// code as on Reddit (leaderboard.html, leaderboard.css, leaderboard-page.ts), with the preview standing in for
// Reddit. There is no post there, so the day is the one the preview's `/api/day` answers (today's).
// Built to public/game/leaderboard-preview.js by tools/copy-game.sh; never part of what goes to Reddit.
import { mountBoardPage } from './leaderboard-page';

void (async () => {
  let postData: unknown = null;
  try {
    const res = await fetch('/api/day', { cache: 'no-store' });
    postData = ((await res.json()) as { daily?: unknown }).daily ?? null;
  } catch (error) {
    console.warn('[board-page] the preview answered no day:', error);
  }
  await mountBoardPage(document, { postData });
})();
