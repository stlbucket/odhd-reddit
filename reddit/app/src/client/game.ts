// Hands the web view over to the game: the same production build that goes to function-bucket.com, copied into
// public/game/ by tools/copy-game.sh, which also adds the script that tells the game it is on Reddit (src/host/).
import '../../../../src/ui/boot.css';

const target = new URL('./game/index.html', window.location.href);
target.search = window.location.search;
target.hash = window.location.hash;

fetch(target, { method: 'HEAD' })
  .then((response) => {
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    window.location.replace(target);
  })
  .catch((error: unknown) => {
    const status = document.getElementById('status');
    document.documentElement.classList.remove('booting'); // the loading screen goes, the message shows
    if (status) status.hidden = false;
    if (status) status.textContent = `The game build is missing at ${target.pathname} (${String(error)}). Run pnpm reddit:copy in the game repo.`;
  });
