import { KIND_HEX, kindSize, WOOL_HEX } from '../game/sheep-kinds';
import { ASSAULT, SPECIAL_KINDS } from '../game/sim';
import { esc } from './format';

/**
 * The sheep guide (owner 2026-11-20): the `?` button's popup. The Dude and his dog come first (CAST),
 * the bulls and the wolves last (beastGuide); between them one card for every kind of sheep, with a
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

/** The Dude's and the dog's colours: Art/palette.toml (handler_robe, robe_trim, shirt, trousers, boot, cap_tweed, crook, skin, hair_brown, lens). */
const DUDE = { coat: '#b9a27c', trim: '#8c7652', shirt: '#f1ede2', legs: '#6f7f8c', boot: '#5a4030', cap: '#7a5a3a', crook: '#c8a66a', skin: '#e0b090', hair: '#6b4a32', lens: '#3a3d44' };
const COLLIE = { black: '#1d1d22', white: '#f4f2ea' };
/** `horn` and `straw` are Art/palette.toml's; the hide and fur are picked to read on the card's grass. */
const BULL = { hide: '#1c1a1c', horn: '#d9c9a3', ring: '#e2b54a' };
const WOLF = { fur: '#7b808c', dark: '#5c606b', muzzle: '#b9bcc4', eye: '#ffd24a', steel: '#3a3d44' };

/** The two who work the flock, shown before it (owner 2026-11-20): the Dude, then his dog. */
export const CAST: GuideEntry[] = [
  { id: 'dude', name: 'The Dude', color: DUDE.coat, size: 1, look: 'long coat, flat cap, shades and a crook', often: 'at his post by the gate', worth: '', text: 'That is you. He never touches a sheep: he stands at the gate and calls the commands, and every button on the pad is one of his calls to the dog.' },
  { id: 'dog', name: 'His dog', color: COLLIE.black, size: 1, look: 'black and white border collie', often: 'wherever you send him', worth: '', text: 'A nice varmint. He runs round the flock, holds his eye on it and pushes it where you ask. He does what he is told and no more, so how calm the sheep stay is down to you.' },
];

/** The others on the field (owner 2026-11-20), shown after the flock: the bulls, then the wolves. `assault` says whether this is the Assault mode. */
export function beastGuide(p: P, assault: boolean): GuideEntry[] {
  const most = p.course === 'competition' || num(p, 'bullChance') <= 0 ? 0 : Math.round(num(p, 'bullMax'));
  const pts = Math.round(num(p, 'wolfPoints'));
  return [
    { id: 'bull', name: 'Bull', color: BULL.hide, size: 1, look: 'big, black and horned', often: most > 0 ? `up to ${most} on a field` : 'not on this course', worth: '', text: 'He ambles from one grazing spot to the next and nothing moves him. The sheep go round him as they would a rock, only wider, and the dog cannot work sheep through him, so plan the drive round where he is heading.' },
    { id: 'wolf', name: 'Wolves', color: WOLF.fur, size: 1, look: 'grey, in pairs, with a mortar', often: assault ? `from ${Math.round(ASSAULT.delay)} seconds in` : 'Assault only', worth: pts > 0 ? `+${pts}` : '', text: `They come over the hills, set a mortar up outside the fence and shell the loose sheep. A round kills, stuns or panics the sheep near where it lands. A big rock shields them, and penned sheep are safe. Send the dog to battle stations to shoot back: each wolf routed or killed is worth ${pts} points.` },
  ];
}

/** The Dude, side on, facing right, standing on the baseline at (cx, 70) with his crook planted in front of him. */
function dudeShape(cx: number): string {
  const d = DUDE;
  return (
    `<g transform="translate(${cx} 70)"><ellipse cx="1" cy="0" rx="17" ry="3.500" fill="rgba(0,0,0,0.28)"/>` +
    `<path d="M13 0V-53q0-7 6-7t6 6" fill="none" stroke="${d.crook}" stroke-width="2.600" stroke-linecap="round"/>` +
    `<g fill="${d.legs}"><rect x="-6" y="-24" width="5" height="21"/><rect x="1" y="-24" width="5" height="21"/></g>` +
    `<g fill="${d.boot}"><rect x="-7" y="-5" width="8" height="5" rx="1"/><rect x="0" y="-5" width="8" height="5" rx="1"/></g>` +
    `<rect x="-5" y="-46" width="12" height="25" fill="${d.shirt}"/>` +
    `<path d="M-8-47H3L2-12H-13Z" fill="${d.coat}" stroke="rgba(0,0,0,0.35)" stroke-width="1" paint-order="stroke"/><path d="M-12.600-15H2.100L2-12H-13Z" fill="${d.trim}"/>` +
    `<path d="M-1-43L11-29" fill="none" stroke="${d.coat}" stroke-width="6" stroke-linecap="round"/><path d="M8-32.500L11-29" fill="none" stroke="${d.trim}" stroke-width="6"/><circle cx="12.500" cy="-27.500" r="3" fill="${d.skin}"/>` +
    `<rect x="-5" y="-59" width="11" height="12" rx="2" fill="${d.skin}"/><path d="M-5-58h4v9h-4z" fill="${d.hair}"/><rect x="0" y="-51" width="6" height="5" rx="1" fill="${d.hair}"/>` +
    `<rect x="-6" y="-62" width="12" height="4.500" rx="1.500" fill="${d.cap}"/><rect x="4" y="-59.500" width="6" height="2" rx="1" fill="${d.cap}"/><rect x="1.500" y="-56.500" width="5.500" height="3.200" rx="0.800" fill="${d.lens}"/></g>`
  );
}

/** The collie, side on, facing right, standing on the baseline at (cx, 70): black coat, white ruff, muzzle, socks and tail tip. */
function dogShape(cx: number): string {
  const c = COLLIE;
  const legs = [-16, -11, 7, 12].map((x) => `<rect x="${x}" y="-12" width="3.800" height="8" fill="${c.black}"/><rect x="${x}" y="-4.500" width="3.800" height="4.500" rx="1" fill="${c.white}"/>`).join('');
  return (
    `<g transform="translate(${cx} 70) scale(0.900)"><ellipse cx="0" cy="0" rx="26" ry="3.500" fill="rgba(0,0,0,0.28)"/>` +
    `<path d="M-18-17q-11 1-14 11" fill="none" stroke="${c.black}" stroke-width="4.500" stroke-linecap="round"/><circle cx="-32" cy="-6" r="2.600" fill="${c.white}"/>` +
    `<g stroke="rgba(255,255,255,0.28)" stroke-width="1" paint-order="stroke">${legs}<ellipse cx="-3" cy="-17" rx="18" ry="8" fill="${c.black}"/>` +
    `<ellipse cx="12" cy="-16" rx="6" ry="9" fill="${c.white}"/><path d="M14-30l2-9 6 7z" fill="${c.black}"/><ellipse cx="20" cy="-27" rx="7.500" ry="6.500" fill="${c.black}"/></g>` +
    `<ellipse cx="27" cy="-24.500" rx="5.500" ry="3.400" fill="${c.white}"/><circle cx="32" cy="-25.500" r="1.500" fill="${c.black}"/><circle cx="22.500" cy="-28.500" r="1.200" fill="#fff"/></g>`
  );
}

/** A bull, side on, facing right, on the baseline at (cx, 70): black, humped, horned, a ring in his nose. */
function bullShape(cx: number): string {
  const b = BULL;
  const legs = [-21, -14, 8, 15].map((x) => `<rect x="${x}" y="-15" width="5.500" height="15" rx="1.500"/>`).join('');
  return (
    `<g transform="translate(${cx} 70) scale(0.950)"><ellipse cx="2" cy="0" rx="34" ry="4" fill="rgba(0,0,0,0.28)"/>` +
    `<path d="M-27-30q-7 5-4 18" fill="none" stroke="${b.hide}" stroke-width="2.600" stroke-linecap="round"/>` +
    `<g fill="${b.hide}" stroke="rgba(255,255,255,0.28)" stroke-width="1" paint-order="stroke">${legs}<ellipse cx="-3" cy="-26" rx="26" ry="14"/><ellipse cx="11" cy="-34" rx="13" ry="11"/><ellipse cx="29" cy="-25" rx="9.500" ry="8.500"/></g>` +
    `<path d="M26-32q1-10 10-10" fill="none" stroke="${b.horn}" stroke-width="3" stroke-linecap="round"/>` +
    `<circle cx="37.500" cy="-19" r="2.400" fill="none" stroke="${b.ring}" stroke-width="1.300"/><circle cx="32" cy="-27.500" r="1.400" fill="#fff"/></g>`
  );
}

/** A wolf, side on, facing right, on the baseline at (cx, 70), and the team's mortar at (mx, 70). */
function wolfShape(cx: number, mx: number): string {
  const w = WOLF;
  const legs = [-17, -12, 7, 12].map((x) => `<rect x="${x}" y="-14" width="3.800" height="14" rx="1"/>`).join('');
  return (
    `<g transform="translate(${mx} 70)"><ellipse cx="1" cy="0" rx="12" ry="2.600" fill="rgba(0,0,0,0.28)"/><path d="M6-17L10-1" stroke="${w.steel}" stroke-width="1.600" stroke-linecap="round"/>` +
    `<path d="M-3-3L5-23" stroke="${w.dark}" stroke-width="5.500"/><rect x="-8" y="-3.500" width="14" height="3.500" rx="1" fill="${w.steel}"/></g>` +
    `<g transform="translate(${cx} 70)"><ellipse cx="0" cy="0" rx="26" ry="3.500" fill="rgba(0,0,0,0.28)"/>` +
    `<path d="M-20-21q-10 4-9 15" fill="none" stroke="${w.fur}" stroke-width="5.500" stroke-linecap="round"/><g fill="${w.dark}">${legs}</g>` +
    `<g fill="${w.fur}" stroke="rgba(0,0,0,0.35)" stroke-width="1" paint-order="stroke"><ellipse cx="-3" cy="-20" rx="19" ry="8"/><ellipse cx="12" cy="-22" rx="7" ry="9.500"/>` +
    `<path d="M13-35l1.500-9 5 7zM19-36l2.500-8 3.500 8z"/><ellipse cx="19.500" cy="-31" rx="7.500" ry="6.500"/></g>` +
    `<path d="M23-35L36-29.500 24-26z" fill="${w.muzzle}"/><circle cx="35.500" cy="-29.500" r="1.500" fill="#1d1d22"/><circle cx="22" cy="-32.500" r="1.300" fill="${w.eye}"/></g>`
  );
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

/** The card's drawing: the Dude, the dog, a bull, a wolf with the mortar, or the sheep at its size on grass; a lamb stands beside a faint ewe so its size reads. */
export function sheepSvg(e: GuideEntry): string {
  const pair = e.id === 'lamb';
  const who = e.id === 'dude' ? dudeShape(56) : e.id === 'dog' ? dogShape(60) : e.id === 'bull' ? bullShape(58) : e.id === 'wolf' ? wolfShape(44, 100) : pair ? sheepShape(46, hex(WOOL_HEX), 1, true) + sheepShape(88, e.color, e.size) : sheepShape(60, e.color, e.size);
  return (
    `<svg viewBox="0 0 120 80" role="img" aria-label="${esc(`${e.name}: ${e.look}`)}"><rect width="120" height="80" rx="8" fill="#55803f"/><rect y="62" width="120" height="18" rx="8" fill="#4a7237"/>` +
    who +
    `</svg>`
  );
}

export function guideHtml(p: P, assault = false): string {
  const cards = [...CAST, ...sheepGuide(p), ...beastGuide(p, assault)]
    .map(
      (e) =>
        `<article class="kind ${esc(e.id)}">${sheepSvg(e)}<div><h3>${esc(e.name)}${e.worth ? ` <b>${esc(e.worth)}</b>` : ''}</h3>` +
        `<p class="look"><i style="background:${e.color}"></i>${esc(e.look)} · ${esc(e.often)}</p><p>${esc(e.text)}</p></div></article>`,
    )
    .join('');
  return (
    `<div class="box" role="dialog" aria-modal="true" aria-labelledby="sheep-h"><div class="head"><h2 id="sheep-h">Who is on the field</h2><button type="button" class="x" data-x>close <kbd>esc</kbd></button></div>` +
    `<div class="kinds">${cards}</div></div>`
  );
}

/** Open the popup. The course holds still while it is up, and it owns the keyboard (esc closes). */
export function openSheepGuide(doc: Document, opts: { params(): P; assault(): boolean; isPaused(): boolean; togglePause(): void }): void {
  if (doc.getElementById('sheep-pop')) return;
  const held = !opts.isPaused();
  if (held) opts.togglePause();
  const pop = doc.createElement('div');
  pop.id = 'sheep-pop';
  pop.innerHTML = guideHtml(opts.params(), opts.assault());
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
