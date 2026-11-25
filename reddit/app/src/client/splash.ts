// The post as it sits in the feed (inline): a title and Play, which opens the game in expanded mode.
import { requestExpandedMode } from '@devvit/web/client';

document.getElementById('play-button')?.addEventListener('click', (event) => {
  requestExpandedMode(event, 'game');
});
