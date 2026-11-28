// The splash in `pnpm reddit:preview` (reddit/docs/plan.md, M8): the same markup, style and page code as on Reddit
// (splash.html, splash.css, splash-page.ts), with the preview standing in for Reddit. There is no post there, so the
// day is the one the preview's `/api/day` answers (today's), and Play opens the previewed game in the same tab.
// Built to public/game/splash-preview.js by tools/copy-game.sh; never part of what goes to Reddit.
import { mountSplash } from './splash-page';

void (async () => {
  let postData: unknown = null;
  try {
    const res = await fetch('/api/day', { cache: 'no-store' });
    postData = ((await res.json()) as { daily?: unknown }).daily ?? null;
  } catch (error) {
    console.warn('[splash] the preview answered no day:', error);
  }
  await mountSplash(document, {
    postData,
    open: () => window.location.assign('./index.html'),
    openBoard: () => window.location.assign('./leaderboard.html'),
  });
})();
