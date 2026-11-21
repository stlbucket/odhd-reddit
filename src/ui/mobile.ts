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
  const islandSide = () => {
    const legacy = (window as unknown as { orientation?: unknown }).orientation;
    const a = typeof legacy === 'number' ? legacy : (screen.orientation?.angle ?? 0);
    const type = screen.orientation?.type;
    let left = a === 90 || type === 'landscape-primary'; // turned anticlockwise: the top of the phone is on the left
    let right = a === -90 || a === 270 || type === 'landscape-secondary';
    // Opened from the home screen, an iPhone can report no rotation while it is held sideways (and
    // send no event), so the side is unknown: keep clear on both. The insets are zero where there is no island.
    if (!left && !right && matchMedia('(orientation: landscape)').matches) left = right = true;
    const c = doc.documentElement.classList;
    c.toggle('island-left', left);
    c.toggle('island-right', right);
  };
  islandSide();
  window.addEventListener('orientationchange', islandSide);
  window.addEventListener('resize', islandSide);
  window.addEventListener('pageshow', islandSide);
  screen.orientation?.addEventListener?.('change', islandSide);
}
