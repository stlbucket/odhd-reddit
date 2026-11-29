import { KIND_HEX, kindSize, WOOL_HEX } from '../game/sheep-kinds';
import { SPECIAL_KINDS } from '../game/sim';
import { FRIENDS_SHOWN } from '../game/sim/friends';
import { esc, fmt } from './format';

/**
 * The sheep guide (owner 2026-11-20): the `?` button's popup. The shepherd and his dog Doug come first (CAST),
 * the bulls last (beastGuide); between them one card for every kind of sheep, with a
 * drawing in the colour and at the size the field shows it, how often this course carries it, what
 * it is worth and how it behaves. The numbers are read from the live params, so the cards stay true
 * in every mode (Sheep Jerky's two or three of each, a competition flock of plain ewes).
 *
 * In a TARGET GAME (owner 2026-11-21: Gold Rush, The Nursery, Black Sheep Row, Skittish Flats; sim `targetKind`)
 * the popup is not the cast but how that game is played (`gameGuide`): the sheep it is after and its rules, with
 * the numbers read from the live params. The page opens it by itself the first time a player enters each of them.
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
  /** A one-kind game (sim `flockKind`): the flock is all this kind. */
  const one = typeof p.flockKind === 'string' && p.flockKind !== 'mixed' ? p.flockKind : '';
  /** Gold Rush (sim `goldenPerGroup`): that many golden ewes in every group, and no other special. */
  const perGroup = Math.round(num(p, 'goldenPerGroup'));
  /** …or only this many of it, among ordinary ewes (sim `flockKindCount`); 0: all of it. */
  const few = one && one !== 'lamb' ? Math.round(num(p, 'flockKindCount')) : 0;
  const often = (chance: string): string =>
    perGroup > 0 && !one ? (chance === 'goldenChance' ? `${perGroup === 1 ? 'one' : perGroup} in every group` : 'not on this course') : one ? (chance === `${one}Chance` ? (one === 'lamb' ? 'one beside every ewe' : few > 0 ? `${few} among the ewes` : 'every sheep in the flock') : 'not on this course') : off ? 'not on this course' : hi > 0 ? `${Math.min(lo, hi) === hi ? hi : `${Math.min(lo, hi)}–${hi}`} in every flock` : `${Math.round(num(p, chance) * 100)}% of courses, one at most`;
  const about: Record<string, { look: string; chance: string; mult: string; text: (m: string) => string }> = {
    golden: { look: 'gold wool', chance: 'goldenChance', mult: 'goldenMult', text: (m) => `Worth ${m} an ordinary sheep, on top of the calm and chain multipliers. She behaves like any other ewe, so the only trick is to take her out quietly.` },
    lamb: { look: 'ordinary wool, much smaller, beside its mother', chance: 'lambChance', mult: 'lambMult', text: (m) => `Stays close to its mother and follows her in. Worth ${m} when it goes through the gate right behind her, so move the ewe and the lamb comes too.` },
    ram: { look: 'tan wool, the biggest sheep', chance: 'ramChance', mult: 'ramMult', text: (m) => `Stubborn. He feels less of the dog, walks slower, and will turn to face the dog and stand his ground. When he does, the camera closes in for the stand-off: time the heel nip on the bar to send him running. Worth ${m}.` },
    black: { look: 'near-black wool', chance: 'blackChance', mult: 'blackMult', text: (m) => `Nervous. She feels the dog more than the rest, and when she panics she spooks the sheep around her. Give her room and go easy. Worth ${m}.` },
    bell: { look: 'light blue wool, a little larger', chance: 'bellChance', mult: 'bellMult', text: (m) => `The leader. Sheep within earshot tend to go where she goes, so steering her steers them. Worth ${m} if she is the first sheep out through the gate.` },
    yearling: { look: 'pale peach wool, slight', chance: 'yearlingChance', mult: 'yearlingMult', text: (m) => `Skittish. She moves off from much further away than the others, so she is easy to rush. Worth ${m}, but only if she goes out CALM or PERFECT.` },
  };
  const out: GuideEntry[] = [
    { id: 'ewe', name: 'Ewe', color: hex(WOOL_HEX), size: 1, look: 'off-white wool', often: one === 'lamb' ? 'half the flock, a lamb beside each' : few > 0 ? 'the rest of the flock' : one ? 'not on this course' : 'the rest of the flock', worth: '', text: 'The ordinary sheep. She moves away from the dog, keeps with her neighbours and pays the flock\'s base value, more if she goes out calm.' },
  ];
  for (const k of SPECIAL_KINDS as { id: string; label: string }[]) {
    const a = about[k.id];
    if (!a) continue;
    const m = times(num(p, a.mult, 1));
    out.push({ id: k.id, name: k.label, color: hex(KIND_HEX[k.id] ?? WOOL_HEX), size: kindSize(k.id, p as { yearlingSize?: number }), look: a.look, often: often(a.chance), worth: m, text: a.text(m) });
  }
  return out;
}

/** The shepherd's spacesuit, in his model's colours (Art/Generators/astronaut_shepherd/build.py); the crook is Art/palette.toml's. */
const SUIT = { suit: '#eef1f3', joint: '#aab4bd', pack: '#d3dae0', visor: '#e2a93a', glove: '#7d8791', stripe: '#c4242b', panel: '#3d4650', crook: '#c8a66a' };
/** The robe the gate friend Mod wears: Art/palette.toml's handler_robe, robe_trim and boot (the handler's own until 2026-11-27). */
const ROBE = { coat: '#b9a27c', trim: '#8c7652', boot: '#5a4030' };
const COLLIE = { black: '#1d1d22', white: '#f4f2ea' };
/** `horn` and `straw` are Art/palette.toml's; the hide and fur are picked to read on the card's grass. */
const BULL = { hide: '#1c1a1c', horn: '#d9c9a3', ring: '#e2b54a' };

/** The two who work the flock, shown before it (owner 2026-11-20): the shepherd, then his dog. The shepherd is an astronaut and the dog is Doug (owner 2026-11-27). */
export const CAST: GuideEntry[] = [
  { id: 'shepherd', name: 'The Shepherd', color: SUIT.suit, size: 1, look: 'a white spacesuit, a gold visor and a crook', often: 'at his post by the gate', worth: '', text: 'That is you. He never touches a sheep: he stands at the gate and calls the commands, and every button on the pad is one of his calls to Doug.' },
  { id: 'dog', name: 'Doug', color: COLLIE.black, size: 1, look: 'black and white border collie', often: 'wherever you send him', worth: '', text: 'A good dog, and he knows it. He runs round the flock, holds his eye on it and pushes it where you ask. He does what he is told and no more, so how calm the sheep stay is down to you.' },
];

/** The others on the field (owner 2026-11-20), shown after the flock: the bulls. The wolves' card went when Assault became `coming soon` (owner 2026-11-20). */
export function beastGuide(p: P): GuideEntry[] {
  const most = p.course === 'competition' || num(p, 'bullChance') <= 0 ? 0 : Math.round(num(p, 'bullMax'));
  return [
    { id: 'bull', name: 'Bull', color: BULL.hide, size: 1, look: 'big, black and horned', often: most > 0 ? `up to ${most} on a field` : 'not on this course', worth: '', text: 'He ambles from one grazing spot to the next and nothing moves him. The sheep go round him as they would a rock, only wider, and the dog cannot work sheep through him, so plan the drive round where he is heading.' },
  ];
}

/** The gate friends' colours (Art/Generators/gate_friends/build.py). */
const FR = { skin: '#e0b090', crook: '#c8a66a', white: '#f4f2ea', black: '#1d1d22', eye: '#2b2622', blue: '#4f86d9', blond: '#f0d264', sash: '#8fb8e8', eyeBlue: '#2f7fd6', redHair: '#c2401c', jacket: '#c4242b', pants: '#7a5234', gold: '#e2b54a', robe: ROBE.coat, trim: ROBE.trim, modHair: '#e0964a', boot: ROBE.boot };
const SK = 'stroke="rgba(0,0,0,0.35)" stroke-width="1" paint-order="stroke"';

/** The gate friends (owner 2026-11-21), shown last, in a section of their own: who she is and whose sheep she comes for. Kept, and in no popup while `FRIENDS_SHOWN` is off (owner 2026-11-27). */
export const FRIEND_CAST: GuideEntry[] = [
  { id: 'mary', name: 'Mary', color: FR.blue, size: 1, look: 'a little girl in a blue dress and bonnet, with a small crook', often: 'at the gate when a lamb is taken', worth: '', text: 'The lambs are hers. Take one and she comes to the gate, across from the shepherd, to see it in.' },
  { id: 'bo', name: 'Bo', color: FR.white, size: 1, look: 'tall and slender, blond, a white dress and a crook', often: 'at the gate when a black sheep is taken', worth: '', text: 'She has lost her black sheep, and she pays the shepherd to find them. Take one and she is at the gate for it.' },
  { id: 'red', name: 'Red', color: FR.jacket, size: 1, look: 'tall and slender, red hair, a red riding jacket, brown breeches and black boots', often: 'at the gate when a yearling is taken', worth: '', text: 'The skittish yearlings are hers, and she thinks the world of them. Take one and she comes to cheer it home.' },
  { id: 'mod', name: 'Mod', color: FR.robe, size: 1, look: 'reddish-yellow hair and a long robe, closed and the belt tied', often: 'at the gate when a golden ewe is taken', worth: '', text: 'She has plans for the golden fleece. Take a golden ewe and she is at the gate, measuring it up.' },
];

/** A gate friend, side on, facing right, standing on the baseline at (cx, 70), at her height beside the shepherd's. */
function friendShape(id: string, cx: number): string {
  const f = FR;
  const head = (y: number, eye = f.eye) => `<rect x="-4" y="${y}" width="10" height="11" rx="2" fill="${f.skin}"/><circle cx="4.200" cy="${y + 5}" r="0.900" fill="${eye}"/>`;
  const body: Record<string, string> = {
    mary:
      `<ellipse cx="1" cy="0" rx="12" ry="3" fill="rgba(0,0,0,0.28)"/><path d="M11 0V-34q0-5 4.500-5t4.500 4.500" fill="none" stroke="${f.crook}" stroke-width="2" stroke-linecap="round"/>` +
      `<g fill="${f.white}"><rect x="-3" y="-11" width="2.500" height="9"/><rect x="0.500" y="-11" width="2.500" height="9"/></g><g fill="${f.black}"><rect x="-4" y="-3" width="5" height="3" rx="1"/><rect x="0" y="-3" width="5" height="3" rx="1"/></g>` +
      `<path d="M-3-31H4L9-10H-9Z" fill="${f.blue}" ${SK}/><path d="M-9-10H9" stroke="${f.white}" stroke-width="1.600"/>` +
      `<path d="M0-28L9-21" fill="none" stroke="${f.blue}" stroke-width="3.500" stroke-linecap="round"/><circle cx="10.500" cy="-20" r="2" fill="${f.skin}"/>` +
      head(-43) +
      `<path d="M-5.500-31.500V-41q0-4.500 4.500-4.500h2v14z" fill="${f.blue}"/><rect x="0.300" y="-46.500" width="2.200" height="13.500" rx="1" fill="${f.blue}"/><rect x="0.500" y="-32.500" width="3.500" height="1.600" fill="${f.white}"/>`,
    bo:
      `<ellipse cx="1" cy="0" rx="15" ry="3.500" fill="rgba(0,0,0,0.28)"/><path d="M14 0V-55q0-6 5.500-6t5.500 5.500" fill="none" stroke="${f.crook}" stroke-width="2.400" stroke-linecap="round"/>` +
      `<rect x="3" y="-3" width="7" height="3" rx="1" fill="${f.boot}"/><rect x="-6.500" y="-59" width="5" height="27" rx="2" fill="${f.blond}"/>` +
      `<path d="M-4-47H5L11-1H-11Z" fill="${f.white}" ${SK}/><rect x="-4.800" y="-37" width="10.800" height="3" fill="${f.sash}"/>` +
      `<path d="M0-44L12-31" fill="none" stroke="${f.white}" stroke-width="4" stroke-linecap="round"/><circle cx="13.500" cy="-30" r="2.400" fill="${f.skin}"/><rect x="-1" y="-49.500" width="4" height="3" fill="${f.skin}"/>` +
      head(-60, f.eyeBlue) +
      `<rect x="-5" y="-62" width="11" height="4" rx="1.500" fill="${f.blond}"/><rect x="-6.500" y="-60" width="4.500" height="12" rx="2" fill="${f.blond}"/><rect x="3" y="-59" width="3" height="2.500" fill="${f.blond}"/>`,
    red:
      `<ellipse cx="1" cy="0" rx="13" ry="3.500" fill="rgba(0,0,0,0.28)"/><path d="M-5-52q-5 7-2 19" fill="none" stroke="${f.redHair}" stroke-width="3.500" stroke-linecap="round"/>` +
      `<g fill="${f.pants}"><rect x="-5.500" y="-31" width="5" height="15"/><rect x="0.500" y="-31" width="5" height="15"/></g>` +
      `<g fill="${f.black}"><rect x="-5" y="-17" width="4.500" height="15"/><rect x="1" y="-17" width="4.500" height="15"/><rect x="-6" y="-4" width="8" height="4" rx="1"/><rect x="0" y="-4" width="8" height="4" rx="1"/></g>` +
      `<path d="M-5-47H6L7.500-28H-7Z" fill="${f.jacket}" ${SK}/><rect x="-3" y="-48.500" width="7.500" height="2.500" fill="${f.black}"/>` +
      [-42, -38, -34].map((y) => `<circle cx="5.300" cy="${y}" r="0.900" fill="${f.gold}"/>`).join('') +
      `<path d="M0-44L2-30" fill="none" stroke="${f.jacket}" stroke-width="4.200" stroke-linecap="round" ${''}/><circle cx="2.200" cy="-28.500" r="2.400" fill="${f.black}"/><rect x="-1" y="-49.500" width="4" height="2" fill="${f.skin}"/>` +
      head(-60) +
      `<rect x="-5" y="-62.500" width="11" height="4.500" rx="1.500" fill="${f.redHair}"/><rect x="-6" y="-60" width="4.500" height="9" rx="2" fill="${f.redHair}"/><rect x="3" y="-59" width="3" height="2.500" fill="${f.redHair}"/>`,
    mod:
      `<ellipse cx="1" cy="0" rx="14" ry="3.500" fill="rgba(0,0,0,0.28)"/><g fill="${f.skin}"><rect x="-4" y="-11" width="3" height="9"/><rect x="1" y="-11" width="3" height="9"/></g>` +
      `<g fill="${f.trim}"><rect x="-5" y="-3" width="7" height="3" rx="1"/><rect x="0" y="-3" width="7" height="3" rx="1"/></g>` +
      `<path d="M-6-41H6L8-9H-9Z" fill="${f.robe}" ${SK}/><path d="M-8.800-12H7.800L8-9H-9Z" fill="${f.trim}"/><rect x="-7.200" y="-28" width="14.200" height="2.600" fill="${f.trim}"/><rect x="5" y="-27" width="2" height="8.500" fill="${f.trim}"/>` +
      `<path d="M6-41L3-33" fill="none" stroke="${f.trim}" stroke-width="2"/>` +
      `<path d="M0-38L4-25" fill="none" stroke="${f.robe}" stroke-width="5" stroke-linecap="round"/><path d="M3.400-27L4-25" fill="none" stroke="${f.trim}" stroke-width="5"/><circle cx="4.400" cy="-23.300" r="2.400" fill="${f.skin}"/><rect x="-1" y="-43.500" width="4" height="3" fill="${f.skin}"/>` +
      head(-53) +
      `<rect x="-5.500" y="-56" width="12" height="5" rx="2" fill="${f.modHair}"/><rect x="-6.500" y="-54" width="6" height="12" rx="2" fill="${f.modHair}"/><rect x="2.500" y="-52.500" width="3.500" height="2.500" fill="${f.modHair}"/>`,
  };
  return `<g transform="translate(${cx} 70)">${body[id] ?? ''}</g>`;
}

/** The shepherd, side on, facing right, standing on the baseline at (cx, 70) in his spacesuit, his crook planted in front of him. */
function shepherdShape(cx: number): string {
  const d = SUIT;
  return (
    `<g transform="translate(${cx} 70)"><ellipse cx="1" cy="0" rx="17" ry="3.500" fill="rgba(0,0,0,0.28)"/>` +
    `<path d="M13 0V-53q0-7 6-7t6 6" fill="none" stroke="${d.crook}" stroke-width="2.600" stroke-linecap="round"/>` +
    `<path d="M-10-45V-57" stroke="${d.joint}" stroke-width="1"/><circle cx="-10" cy="-58" r="1.400" fill="${d.stripe}"/>` +
    `<rect x="-13" y="-46" width="7" height="23" rx="1.500" fill="${d.pack}" ${SK}/>` +
    `<g fill="${d.suit}" ${SK}><rect x="-6" y="-24" width="5.500" height="21"/><rect x="0.500" y="-24" width="5.500" height="21"/></g>` +
    `<g fill="${d.joint}"><rect x="-6" y="-15" width="5.500" height="2"/><rect x="0.500" y="-15" width="5.500" height="2"/><rect x="-7" y="-5" width="8.500" height="5" rx="1.500"/><rect x="0" y="-5" width="8.500" height="5" rx="1.500"/></g>` +
    `<rect x="-7" y="-46" width="13" height="23" rx="2" fill="${d.suit}" ${SK}/><rect x="-7" y="-26" width="13" height="2.500" fill="${d.joint}"/><rect x="3" y="-41" width="3.500" height="7" rx="0.800" fill="${d.panel}"/>` +
    `<path d="M-1-43L11-29" fill="none" stroke="rgba(0,0,0,0.35)" stroke-width="7.600" stroke-linecap="round"/><path d="M-1-43L11-29" fill="none" stroke="${d.suit}" stroke-width="6" stroke-linecap="round"/>` +
    `<path d="M2.500-39L5-36" fill="none" stroke="${d.stripe}" stroke-width="6"/><circle cx="12.500" cy="-27.500" r="3.200" fill="${d.glove}"/>` +
    `<rect x="-5" y="-48.500" width="10" height="3" rx="1" fill="${d.joint}"/>` +
    `<circle cx="0.500" cy="-55" r="7.500" fill="${d.suit}" ${SK}/><path d="M2-60.500q6 0.500 6 5.500t-6 5.500q-2.500-5.500 0-11z" fill="${d.visor}"/></g>`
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

/** The card's drawing: the shepherd, the dog, a bull, or the sheep at its size on grass; a lamb stands beside a faint ewe so its size reads. */
export function sheepSvg(e: GuideEntry): string {
  const pair = e.id === 'lamb';
  const who = FRIEND_CAST.some((f) => f.id === e.id) ? friendShape(e.id, 54) : e.id === 'shepherd' ? shepherdShape(56) : e.id === 'dog' ? dogShape(60) : e.id === 'bull' ? bullShape(58) : pair ? sheepShape(46, hex(WOOL_HEX), 1, true) + sheepShape(88, e.color, e.size) : sheepShape(60, e.color, e.size);
  return (
    `<svg viewBox="0 0 120 80" role="img" aria-label="${esc(`${e.name}: ${e.look}`)}"><rect width="120" height="80" rx="8" fill="#55803f"/><rect y="62" width="120" height="18" rx="8" fill="#4a7237"/>` +
    who +
    `</svg>`
  );
}

/** What a target game's popup says: who it is after and how it is played. */
export interface GameGuide {
  /** The kind the game is after, as its card in the cast. */
  target: GuideEntry;
  /** The rules, in the order a player meets them. */
  rules: string[];
}

/** The kinds a target game can be after (sim `turnSpec`). */
const TARGETS = ['golden', 'lamb', 'black', 'yearling'];
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const word = (n: number): string => WORDS[n] ?? String(n);

/** The game guide for these params, or null when they are not a target game's. `count`: how many of the kind are on the field. */
export function gameGuide(p: P, count: number): GameGuide | null {
  const kind = typeof p.targetKind === 'string' ? p.targetKind : '';
  const target = sheepGuide(p).find((e) => e.id === kind);
  if (!TARGETS.includes(kind) || !target) return null;
  const them = kind === 'golden' ? 'golden ewes' : kind === 'lamb' ? 'lambs' : kind === 'black' ? 'black sheep' : 'yearlings';
  const one = kind === 'golden' ? 'a golden ewe' : kind === 'lamb' ? 'a lamb' : kind === 'black' ? 'a black sheep' : 'a yearling';
  const her = kind === 'lamb' ? 'it' : 'her';
  const cost = fmt(num(p, 'targetStrayCost'));
  const rules = [
    `Take the ${word(count)} ${them} out of the pasture. The game is over the moment the last one is through the gate.`,
    `Leave the rest in the pasture. Every other sheep that goes out costs ${cost}.`,
    `To get ${one} on ${kind === 'lamb' ? 'its' : 'her'} own, take ${her}.`,
  ];
  if (kind === 'lamb') rules.push('A lamb left alone goes after its mother, and a mother who goes out costs you: take the lamb and work it away from her.');
  if (kind === 'black') rules.push('She is nervous: she feels the dog more than the ewes do, and when she panics she spooks the sheep round her.');
  if (kind === 'yearling') rules.push(`She moves off from much further away than the ewes, and only pays her ${target.worth} if she goes out calm.`);
  return { target, rules };
}

/** `game`: a target game's popup (its title, how many of its kind are on the field); without it, or in any other game, the cast. */
export function guideHtml(p: P, game?: { title: string; count: number }): string {
  const g = game ? gameGuide(p, game.count) : null;
  if (g && game) {
    const e = g.target;
    return (
      `<div class="box game" role="dialog" aria-modal="true" aria-labelledby="sheep-h"><div class="head"><h2 id="sheep-h">${esc(game.title)}: How to Play</h2><button type="button" class="x" data-x>close <kbd>esc</kbd></button></div>` +
      `<div class="how"><article class="kind ${esc(e.id)}">${sheepSvg(e)}<div><h3>${esc(e.name)}${e.worth ? ` <b>${esc(e.worth)}</b>` : ''}</h3>` +
      `<p>${esc(e.text)}</p></div></article>` +
      `<ol>${g.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ol></div></div>`
    );
  }
  const card = (e: GuideEntry): string =>
    `<article class="kind ${esc(e.id)}">${sheepSvg(e)}<div><h3>${esc(e.name)}${e.worth ? ` <b>${esc(e.worth)}</b>` : ''}</h3>` +
    `<p>${esc(e.text)}</p></div></article>`;
  // the cast, then the gate friends in a section of their own at the end (owner 2026-11-21), when they are shown at all
  const cards = [...CAST, ...sheepGuide(p), ...beastGuide(p)].map(card).join('') + (FRIENDS_SHOWN ? `<h3 class="sect">At the gate</h3>` + FRIEND_CAST.map(card).join('') : '');
  return (
    `<div class="box" role="dialog" aria-modal="true" aria-labelledby="sheep-h"><div class="head"><h2 id="sheep-h">Who Is on the Field</h2><button type="button" class="x" data-x>close <kbd>esc</kbd></button></div>` +
    `<div class="kinds">${cards}</div></div>`
  );
}

/** Open the popup. The course holds still while it is up, and it owns the keyboard (esc closes). */
export function openSheepGuide(doc: Document, opts: { params(): P; isPaused(): boolean; togglePause(): void; game?(): { title: string; count: number } | undefined }): void {
  if (doc.getElementById('sheep-pop')) return;
  const held = !opts.isPaused();
  if (held) opts.togglePause();
  const pop = doc.createElement('div');
  pop.id = 'sheep-pop';
  pop.innerHTML = guideHtml(opts.params(), opts.game?.());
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
