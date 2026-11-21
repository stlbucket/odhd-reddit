/**
 * Phone niceties from web/sheep/3d.html's head: no pinch / double-tap zoom (fast taps on the pad
 * read as a double-tap), two thumbs on the buttons is not a pinch, and in landscape the page keeps
 * clear of the notch / Dynamic Island on whichever side it sits (html.island-left / .island-right).
 */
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
  const islandSide = () => {
    const legacy = (window as unknown as { orientation?: unknown }).orientation;
    const a = typeof legacy === 'number' ? legacy : (screen.orientation?.angle ?? 0);
    const type = screen.orientation?.type;
    const landscape = matchMedia('(orientation: landscape)').matches;
    let left = a === 90 || type === 'landscape-primary'; // turned anticlockwise: the top of the phone is on the left
    let right = a === -90 || a === 270 || type === 'landscape-secondary';
    // Opened from the home screen, an iPhone can report no rotation, or a stale one, while it is
    // held sideways (and send no event), so the side is not to be trusted: keep clear on both.
    if (landscape && (installed || (!left && !right))) left = right = true;
    root.classList.toggle('island-left', left);
    root.classList.toggle('island-right', right);
    // The installed app can also report side insets of zero until the phone is next turned:
    // then use the island's usual inset (59px on current iPhones).
    const cs = getComputedStyle(probe);
    const reported = Math.max(parseFloat(cs.paddingLeft) || 0, parseFloat(cs.paddingRight) || 0);
    if (installed && iphone && notched && landscape && reported === 0) root.style.setProperty('--island-fallback', '59px');
    else root.style.removeProperty('--island-fallback');
  };
  islandSide();
  for (const ms of [300, 1000, 3000]) setTimeout(islandSide, ms); // the values can settle after launch
  window.addEventListener('orientationchange', islandSide);
  window.addEventListener('resize', islandSide);
  window.addEventListener('pageshow', islandSide);
  screen.orientation?.addEventListener?.('change', islandSide);
}
