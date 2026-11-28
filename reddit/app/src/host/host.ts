// Tells the game it is on Reddit: built to one plain script (tools/vite.host.config.ts) that tools/copy-game.sh puts in
// public/game/ and loads ahead of the game's own script. The website's build has no such script and runs as the website.
import { askAhead } from './daily';
import { REDDIT_HOST } from './reddit-host';
import { askSavedAhead } from './settings';

// The day is asked for here, not when the game starts: this script runs before the game's has, so the request goes out
// ahead of every model, texture and sound the game fetches (./daily.ts `askAhead`).
askAhead();
// and so are the player's saved settings and flags (./settings.ts, M15): the page reads them before its first popup
askSavedAhead();
window.__sheepHost = REDDIT_HOST;
