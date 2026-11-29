/**
 * The title at the head of a popup a button of the icon row opens (owner 2026-11-29): that button's icon, and the
 * popup's name beside it as plain words, nothing that looks like a button. Every popup's title is in capitals, as a
 * title is (owner 2026-11-29): `Leader Boards`, `Ready to Play Today's Run?`. The library's, the tutorials', the day's
 * board's and the settings'. The drawings are the buttons' own (index.html `sheep-btn`, `tutorials-btn`, `trophy-btn`,
 * `settings-btn`): change them together.
 */
export const HEAD_ICONS = {
  library: '<path d="M2 2.5h2.5v11H2zM5.500 2.500H8v11H5.500zM9.300 4.100l2.400-.700 2.800 9.600-2.400.700z" />',
  tutorials:
    '<path d="M8 2.200 0.800 6 8 9.800 15.200 6z" /><path d="M3.500 8.700v2.600c0 1.100 2 2.200 4.500 2.200s4.500-1.100 4.500-2.200V8.700L8 11.100z" /><path fill="none" stroke="currentColor" stroke-width="1.200" stroke-linecap="round" d="M14.300 6.500v4" />',
  board: '<path d="M4 2h8v1.5h2.5V5a3 3 0 0 1-2.700 3 4 4 0 0 1-3.050 2.400V12H11v2H5v-2h2.250v-1.600A4 4 0 0 1 4.200 8 3 3 0 0 1 1.500 5V3.500H4zM4 5H3a1.500 1.500 0 0 0 1 1.400zm8 0v1.400A1.500 1.500 0 0 0 13 5z" />',
  settings:
    '<circle cx="8" cy="8" r="5.600" fill="none" stroke="currentColor" stroke-width="2.400" stroke-dasharray="2.199 2.199" /><circle cx="8" cy="8" r="3.500" fill="none" stroke="currentColor" stroke-width="2.200" />',
} as const;

/** `name`: plain words, already safe to put in the page. */
export const headTitle = (icon: keyof typeof HEAD_ICONS, name: string): string =>
  `<h2 class="pop-title"><svg viewBox="0 0 16 16" aria-hidden="true">${HEAD_ICONS[icon]}</svg>${name}</h2>`;
