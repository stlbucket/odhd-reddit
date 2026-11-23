/**
 * Where the game is running, and whether the page is laid out upright.
 *
 * Reddit's app shows a Devvit post's web view upright, with Reddit's own bars above and below it, and gives the page
 * no way to turn it or go full screen (measured on a phone, reddit/docs/platform-notes.md). `?platform=reddit` (set by
 * the Devvit app's hand-off page, reddit/app) or a Devvit web view host means Reddit; `?platform=web` turns it off.
 * The query also works in a desktop browser, to see the layout.
 *
 * The upright layout (game.css `html.upright`: the pasture on top, the command pad under it, a bar of icon buttons at
 * the foot) is what Reddit always gets, and what a phone held upright gets anywhere else (owner 2026-11-23: it took
 * the place of the "rotate your phone" screen). Turned on its side the phone gets the landscape page.
 */
export type Platform = 'web' | 'reddit';

export function detectPlatform(search: string, hostname: string): Platform {
  const asked = new URLSearchParams(search).get('platform');
  if (asked === 'reddit' || asked === 'web') return asked;
  return /(^|\.)devvit\.net$/i.test(hostname) ? 'reddit' : 'web';
}

/** A phone held upright: a touch screen, taller than wide, and narrow. */
export const UPRIGHT_QUERY = '(pointer: coarse) and (orientation: portrait) and (max-width: 600px)';

/** `matches`: the page's `matchMedia(query).matches`. */
export function isUpright(platform: Platform, matches: (query: string) => boolean): boolean {
  return platform === 'reddit' || matches(UPRIGHT_QUERY);
}
