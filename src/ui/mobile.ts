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
    const c = doc.documentElement.classList;
    c.toggle('island-left', a === 90); // turned anticlockwise: the top of the phone is on the left
    c.toggle('island-right', a === -90 || a === 270);
  };
  islandSide();
  window.addEventListener('orientationchange', islandSide);
  screen.orientation?.addEventListener?.('change', islandSide);
}
