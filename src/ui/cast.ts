import { beastGuide, CAST, sheepGuide, sheepSvg, type GuideEntry } from './sheep-guide';
import { esc } from './format';

/**
 * THE CAST (owner 2026-11-27): the second tab of the library's popup (library.ts). Everybody on the field as a
 * character: the shepherd, Doug, one of every kind of sheep and the bull, each with the guide's drawing
 * (sheep-guide.ts) and a short bio. The `?` popup says how each one plays; this says who they are.
 * The gate friends are in no cast: they are shown nowhere (sim/friends.ts).
 */
export const BIOS: Readonly<Record<string, string>> = {
  shepherd: 'Sheps the herd.',
  dog: "Does what he's told... mostly.",
  ewe: 'Goes along, gets along.',
  golden: 'Worth their weight.',
  lamb: 'A gamboling addict.',
  ram: 'The resistance.',
  black: 'A professional worrier.',
  bell: 'The popular girl.',
  yearling: 'The nervous new kid.',
  bull: "You mind your business, he'll mind his.",
};

type P = Record<string, unknown>;

/** The cast in the order the field is met: the shepherd, Doug, the ewe and each special kind, the bull. */
export function castList(p: P): GuideEntry[] {
  return [...CAST, ...sheepGuide(p), ...beastGuide(p)];
}

/** The cast tab's cards. `p`: the live sim params, for the colour and size the field draws each kind at. */
export function castHtml(p: P): string {
  const card = (e: GuideEntry): string =>
    `<article class="kind ${esc(e.id)}">${sheepSvg(e)}<div><h3>${esc(e.name)}</h3><p>${esc(BIOS[e.id] ?? '')}</p></div></article>`;
  return `<div class="kinds">${castList(p).map(card).join('')}</div>`;
}
