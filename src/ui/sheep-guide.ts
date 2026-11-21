import { KIND_HEX, kindSize, WOOL_HEX } from '../game/sheep-kinds';
import { SPECIAL_KINDS } from '../game/sim';
import { esc } from './format';

/**
 * The sheep guide (owner 2026-11-20): the `?` button's popup. One card for every kind of sheep, with a
 * drawing in the colour and at the size the field shows it, how often this course carries it, what
 * it is worth and how it behaves. The numbers are read from the live params, so the cards stay true
 * in every mode (Sheep Jerky's two or three of each, a competition flock of plain ewes).
 */
export interface GuideEntry {
  id: string;
  name: string;
  /** Wool colour, `#rrggbb`. */
  color: string;
  /** Drawn size beside an ordinary ewe. */
  size: number;
  /** How to pick it out on the field. */
  look: string;
  /** How often a course carries it. */
  often: string;
  /** What it pays, short (`×5`), or '' for the ordinary ewe. */
  worth: string;
  text: string;
}

type P = Record<string, unknown>;
const num = (p: P, k: string, d = 0): number => (typeof p[k] === 'number' ? (p[k] as number) : d);
const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;
const times = (n: number): string => `×${+n.toFixed(2)}`;

/** Every kind of sheep for these sim params: the ordinary ewe, then SPECIAL_KINDS in their order. */
export function sheepGuide(p: P): GuideEntry[] {
  const lo = Math.round(num(p, 'specialsEachMin'));
  const hi = Math.round(num(p, 'specialsEachMax'));
  const off = p.course === 'competition' || p.specials === false;
  const often = (chance: string): string =>
    off ? 'not on this course' : hi > 0 ? `${Math.min(lo, hi) === hi ? hi : `${Math.min(lo, hi)}–${hi}`} in every flock` : `${Math.round(num(p, chance) * 100)}% of courses, one at most`;
  const about: Record<string, { look: string; chance: string; mult: string; text: (m: string) => string }> = {
    golden: { look: 'gold wool', chance: 'goldenChance', mult: 'goldenMult', text: (m) => `Worth ${m} an ordinary sheep, on top of the calm and chain multipliers. She behaves like any other ewe, so the only trick is to pen her quietly.` },
    lamb: { look: 'ordinary wool, much smaller, beside its mother', chance: 'lambChance', mult: 'lambMult', text: (m) => `Stays close to its mother and follows her in. Worth ${m} when it goes through the gate right behind her, so move the ewe and the lamb comes too.` },
    ram: { look: 'tan wool, the biggest sheep', chance: 'ramChance', mult: 'ramMult', text: (m) => `Stubborn. He feels less of the dog, walks slower, and will turn to face the dog and stand his ground. Break his stand with a heel nip, a bark, or by lying the dog down for a couple of seconds. Worth ${m}.` },
    black: { look: 'near-black wool', chance: 'blackChance', mult: 'blackMult', text: (m) => `Nervous. She feels the dog more than the rest, and when she panics she spooks the sheep around her. Give her room and go easy. Worth ${m}.` },
    bell: { look: 'light blue wool, a little larger', chance: 'bellChance', mult: 'bellMult', text: (m) => `The leader. Sheep within earshot tend to go where she goes, so steering her steers them. Worth ${m} if she is the first sheep through the pen gate.` },
    yearling: { look: 'pale peach wool, slight', chance: 'yearlingChance', mult: 'yearlingMult', text: (m) => `Skittish. She moves off from much further away than the others, so she is easy to rush. Worth ${m}, but only if she is penned CALM or PERFECT.` },
  };
  const out: GuideEntry[] = [
    { id: 'ewe', name: 'Ewe', color: hex(WOOL_HEX), size: 1, look: 'off-white wool', often: 'the rest of the flock', worth: '', text: 'The ordinary sheep. She moves away from the dog, keeps with her neighbours and pays the flock\'s base value, more if she is penned calm.' },
  ];
  for (const k of SPECIAL_KINDS as { id: string; label: string }[]) {
    const a = about[k.id];
    if (!a) continue;
    const m = times(num(p, a.mult, 1));
    out.push({ id: k.id, name: k.label, color: hex(KIND_HEX[k.id] ?? WOOL_HEX), size: kindSize(k.id, p as { yearlingSize?: number }), look: a.look, often: often(a.chance), worth: m, text: a.text(m) });
  }
  return out;
}

/** One sheep, side on, standing on the baseline at (cx, 70) of a 120 × 80 box. */
function sheepShape(cx: number, color: string, size: number, faint = false): string {
  const s = 0.62 * size;
  const puffs = [[-20, -30, 13], [-6, -36, 14], [9, -35, 13], [20, -28, 12], [-24, -18, 12], [22, -17, 11], [-10, -14, 14], [8, -14, 14], [0, -25, 16]]
    .map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`)
    .join('');
  const legs = [-17, -8, 9, 17].map((x) => `<rect x="${x - 2.5}" y="-12" width="5" height="12" rx="2"/>`).join('');
  return (
    `<g transform="translate(${cx} 70) scale(${s.toFixed(3)})"${faint ? ' opacity="0.45"' : ''}>` +
    `<ellipse cx="0" cy="0" rx="30" ry="4" fill="rgba(0,0,0,0.28)"/><g fill="#2b2622">${legs}</g>` +
    `<g fill="${color}" stroke="rgba(0,0,0,0.35)" stroke-width="1.5" paint-order="stroke">${puffs}</g>` +
    `<g fill="#2b2622" stroke="rgba(255,255,255,0.28)" stroke-width="1"><ellipse cx="33" cy="-27" rx="5" ry="2.6" transform="rotate(-28 33 -27)"/><ellipse cx="35" cy="-21" rx="9" ry="7.5"/></g>` +
    `<circle cx="37.500" cy="-23" r="1.300" fill="#fff"/></g>`
  );
}

/** The card's drawing: the sheep at its size on grass; a lamb stands beside a faint ewe so its size reads. */
export function sheepSvg(e: GuideEntry): string {
  const pair = e.id === 'lamb';
  return (
    `<svg viewBox="0 0 120 80" role="img" aria-label="${esc(`${e.name}: ${e.look}`)}"><rect width="120" height="80" rx="8" fill="#55803f"/><rect y="62" width="120" height="18" rx="8" fill="#4a7237"/>` +
    (pair ? sheepShape(46, hex(WOOL_HEX), 1, true) + sheepShape(88, e.color, e.size) : sheepShape(60, e.color, e.size)) +
    `</svg>`
  );
}

export function guideHtml(p: P): string {
  const cards = sheepGuide(p)
    .map(
      (e) =>
        `<article class="kind ${esc(e.id)}">${sheepSvg(e)}<div><h3>${esc(e.name)}${e.worth ? ` <b>${esc(e.worth)}</b>` : ''}</h3>` +
        `<p class="look"><i style="background:${e.color}"></i>${esc(e.look)} · ${esc(e.often)}</p><p>${esc(e.text)}</p></div></article>`,
    )
    .join('');
  return (
    `<div class="box" role="dialog" aria-modal="true" aria-labelledby="sheep-h"><div class="head"><h2 id="sheep-h">The sheep</h2><button type="button" class="x" data-x>close <kbd>esc</kbd></button></div>` +
    `<div class="kinds">${cards}</div></div>`
  );
}

/** Open the popup. The course holds still while it is up, and it owns the keyboard (esc closes). */
export function openSheepGuide(doc: Document, opts: { params(): P; isPaused(): boolean; togglePause(): void }): void {
  if (doc.getElementById('sheep-pop')) return;
  const held = !opts.isPaused();
  if (held) opts.togglePause();
  const pop = doc.createElement('div');
  pop.id = 'sheep-pop';
  pop.innerHTML = guideHtml(opts.params());
  doc.body.appendChild(pop);
  const close = () => {
    window.removeEventListener('keydown', key, true);
    pop.remove();
    if (held && opts.isPaused()) opts.togglePause();
  };
  const key = (ev: KeyboardEvent) => {
    ev.stopImmediatePropagation(); // no command reaches the dog behind the popup
    if (ev.key === 'Escape') close();
  };
  window.addEventListener('keydown', key, true);
  pop.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    if (t === pop || t.closest('[data-x]')) close();
  });
  console.info('[ui] sheep guide');
}
