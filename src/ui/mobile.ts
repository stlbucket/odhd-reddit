/**
 * Phone niceties from web/sheep/3d.html's head: no pinch / double-tap zoom (fast taps on the pad
 * read as a double-tap), two thumbs on the buttons is not a pinch, and in landscape the page keeps
 * clear of the notch / Dynamic Island on whichever side it sits (html.island-left / .island-right).
 */
/** Each time the island's side was worked out: what the phone reported and the gap that resulted. Read by the diagnostics page (src/ui/diag.ts). */
export const islandLog: string[] = [];

export function installMobile(doc: Document): void {
  for (const t of ['gesturestart', 'gesturechange', 'dblclick']) doc.addEventListener(t, (e) => e.preventDefault(), { passive: false });
  doc.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length > 1 && !(e.target instanceof HTMLCanvasElement)) e.preventDefault();
    },
    { passive: false },
  );
  const root = doc.documentElement;
  const nav = navigator as Navigator & { standalone?: boolean };
  // opened from the home screen (the installed app)
  const installed = nav.standalone === true || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
  const iphone = /iPhone/.test(nav.userAgent);
  // iPhones with a notch or island have the tall screens (over 2:1); the ones without are 16:9
  const notched = Math.max(screen.width, screen.height) / Math.min(screen.width, screen.height) > 2;
  // what the browser says the side insets are, read off a hidden element
  const probe = doc.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding-left:env(safe-area-inset-left,0px);padding-right:env(safe-area-inset-right,0px)';
  root.appendChild(probe);
  // the installed app runs edge to edge, so it keeps the whole safe area clear (src/ui/game.css)
  root.classList.toggle('installed', installed);
  const islandSide = (why: string) => {
    const legacy = (window as unknown as { orientation?: unknown }).orientation;
    const a = typeof legacy === 'number' ? legacy : (screen.orientation?.angle ?? 0);
    const landscape = matchMedia('(orientation: landscape)').matches;
    let left = a === 90; // turned anticlockwise: the top of the phone is on the left
    let right = a === -90 || a === 270;
    // Opened from the home screen, an iPhone can be sideways while the angle still says upright
    // (the rotation event comes a moment after the resize, or not at all): then keep clear on both.
    if (installed && landscape && !left && !right) left = right = true;
    // What the browser reports the side insets to be, and how much narrower than the screen the page already is.
    const cs = getComputedStyle(probe);
    const reported = Math.max(parseFloat(cs.paddingLeft) || 0, parseFloat(cs.paddingRight) || 0);
    const slack = Math.max(screen.width, screen.height) - innerWidth;
    // Chrome on iPhone lays the page out between the island and the far edge already (the page is
    // narrower than the screen by the insets) and still reports the inset: a gap on top is too much.
    const clearAlready = iphone && landscape && reported > 0 && slack >= reported - 1;
    if (clearAlready) left = right = false;
    root.classList.toggle('island-left', left);
    root.classList.toggle('island-right', right);
    // The installed app can also report side insets of zero until the phone is next turned:
    // then use the island's usual inset (59px on current iPhones).
    if (installed && iphone && notched && landscape && reported === 0) root.style.setProperty('--island-fallback', '59px');
    else root.style.removeProperty('--island-fallback');
    // The installed iPhone app can lay the page out wider than the screen and draw it shrunk to
    // fit (Safari's Page Zoom setting does this: 85% gives a page 1.18 times the screen's width),
    // which makes every button smaller than in a browser tab. --ui-zoom is how much wider the
    // page is; src/ui/game.css scales the buttons back up by it.
    const k = innerWidth / (landscape ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height));
    if (installed && iphone && k > 1.03 && k < 2) root.style.setProperty('--ui-zoom', k.toFixed(3));
    else root.style.removeProperty('--ui-zoom');
    const app = doc.getElementById('app');
    const pad = app ? getComputedStyle(app) : null;
    islandLog.push(
      `${(performance.now() / 1000).toFixed(1)}s ${why}: angle ${String(legacy)} | ${screen.orientation?.angle ?? '-'} ${screen.orientation?.type ?? '-'}, ${landscape ? 'landscape' : 'portrait'}, ` +
        `env L/R ${cs.paddingLeft}/${cs.paddingRight}, app pad L/R ${pad?.paddingLeft ?? '-'}/${pad?.paddingRight ?? '-'}, window ${innerWidth}x${innerHeight}, narrower than screen by ${slack}${clearAlready ? ' (browser keeps clear already: no gap)' : ''}`,
    );
    if (islandLog.length > 30) islandLog.shift();
  };
  islandSide('load');
  for (const ms of [300, 1000, 3000]) setTimeout(() => islandSide(`+${ms}ms`), ms); // the values can settle after launch
  window.addEventListener('orientationchange', () => islandSide('orientationchange'));
  window.addEventListener('resize', () => islandSide('resize'));
  window.addEventListener('pageshow', () => islandSide('pageshow'));
  screen.orientation?.addEventListener?.('change', () => islandSide('screen.orientation change'));
}
