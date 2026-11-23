// The post as it sits in the feed (inline): a title and Play, which opens the game in expanded mode.
import { requestExpandedMode } from '@devvit/web/client';

document.getElementById('play-button')?.addEventListener('click', (event) => {
  requestExpandedMode(event, 'game');
});

// what the web view reports about itself (size, orientation, full screen): reddit/docs/platform-notes.md
document.getElementById('probe-link')?.addEventListener('click', (event) => {
  requestExpandedMode(event, 'probe');
});
