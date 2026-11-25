// Tells the game it is on Reddit: built to one plain script (tools/vite.host.config.ts) that tools/copy-game.sh puts in
// public/game/ and loads ahead of the game's own script. The website's build has no such script and runs as the website.
import { REDDIT_HOST } from './reddit-host';

window.__sheepHost = REDDIT_HOST;
