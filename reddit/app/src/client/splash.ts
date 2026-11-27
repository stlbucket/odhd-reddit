// The post as it sits in the feed (inline): the title, which day's game this post is, and Play, which opens the
// game in expanded mode. The game then goes straight to the day's Pasture: there is no start menu on Reddit (M10).
import { context, requestExpandedMode } from '@devvit/web/client';
import { splashDay } from '../shared/day-label';

// the day is the post's own, read from its data (written when the post was made: server/core/post.ts), not today's
const day = document.getElementById('day');
try {
  const label = splashDay(context.postData);
  if (day && label) {
    day.textContent = label;
    day.hidden = false;
  }
} catch (error) {
  console.warn('[splash] the post carries no day that can be read:', error);
}

document.getElementById('play-button')?.addEventListener('click', (event) => {
  requestExpandedMode(event, 'game');
});
