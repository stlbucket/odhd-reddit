// Hands the web view over to the game: the same production build that goes to function-bucket.com, copied into
// public/game/ by tools/copy-game.sh. `?platform=reddit` tells it where it is (the game's src/ui/platform.ts).
const target = new URL('./game/index.html', window.location.href);
target.search = window.location.search;
target.searchParams.set('platform', 'reddit');
target.hash = window.location.hash;

fetch(target, { method: 'HEAD' })
  .then((response) => {
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    window.location.replace(target);
  })
  .catch((error: unknown) => {
    const status = document.getElementById('status');
    if (status) status.textContent = `The game build is missing at ${target.pathname} (${String(error)}). Run pnpm reddit:copy in the game repo.`;
  });
