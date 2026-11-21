import type { FlockSim } from '../game/sim';
import { clock, esc, fmt } from './format';
import { sheepGuide, sheepSvg } from './sheep-guide';

/**
 * The sheep card (owner 2026-11-21): while the game is paused, a click on a sheep opens a small card
 * beside it with that one sheep's attributes: its kind, what it is doing, how bold it is, its
 * stress and condition, what it would pay if it were penned now, and the group it grazes with.
 * `sheepFacts` is DOM-free (tested in Node); `SheepCard` is the element in the stage.
 */
export interface SheepRow {
  label: string;
  value: string;
  /** 0–1: drawn as a small bar under the value. */
  bar?: number;
  tone?: 'good' | 'warn' | 'bad';
}

export interface SheepFacts {
  /** The sim's kind id (`ewe`, `golden`, …). */
  kind: string;
  name: string;
  /** `sheep 7 of 40`. */
  sub: string;
  rows: SheepRow[];
}

interface SimSheep {
  kind: string;
  boldness: number;
  wanderer: boolean;
  group: number;
  mother: number;
  idle: boolean;
  stress: number;
  stressAvg: number;
  cond: number;
  down: boolean;
  lost: boolean;
  through: boolean;
  penT: number;
  panic: boolean;
  trot: boolean;
  trotFast: boolean;
  protest: number;
  stand: boolean;
  defy: boolean;
  nipT: number;
  offV?: number;
  offKind?: string;
  yieldT: number;
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const two = (v: number): string => v.toFixed(2);

/** What the sheep is doing this instant, in a few words. */
export function sheepDoing(s: SimSheep): { text: string; tone?: SheepRow['tone'] } {
  if (s.lost) return { text: 'lost to the wolves', tone: 'bad' };
  if (s.down) return { text: 'injured, down', tone: 'bad' };
  if (s.through) return { text: 'penned', tone: 'good' };
  if (s.stand || s.defy) return { text: 'standing the dog off', tone: 'warn' };
  if ((s.offV ?? 0) > 0) return { text: s.offKind === 'bolt' ? 'bolting from a nip' : s.offKind === 'fast' ? 'trotting fast from a nip' : 'trotting off from a feint', tone: 'warn' };
  if (s.nipT > 0) return { text: 'running from a heel nip', tone: 'warn' };
  if (s.panic) return { text: 'panicking', tone: 'bad' };
  if (s.trot) return { text: s.trotFast ? 'bolting at a trot' : 'trotting in a column', tone: 'warn' };
  if (s.yieldT > 0) return { text: 'yielding, trotting away' };
  if (s.protest > 0) return { text: 'stamping in protest', tone: 'warn' };
  return s.idle ? { text: 'grazing', tone: 'good' } : { text: 'alert, moving off the dog' };
}

/** Everything the card says about sheep `i`, or null if there is no such sheep. */
export function sheepFacts(sim: FlockSim, i: number): SheepFacts | null {
  const sheep = sim.sheep as SimSheep[];
  const s = sheep[i];
  if (!s) return null;
  const guide = sheepGuide(sim.p as Record<string, unknown>).find((e) => e.id === s.kind);
  const doing = sheepDoing(s);
  const rows: SheepRow[] = [{ label: 'doing', value: doing.text, tone: doing.tone }];
  rows.push({ label: 'boldness', value: two(s.boldness), bar: clamp01(s.boldness) });
  const tone = (v: number): SheepRow['tone'] => (v >= sim.p.penCalmStress ? 'bad' : v >= sim.p.penPerfectStress ? 'warn' : 'good');
  rows.push({ label: 'stress now', value: two(s.stress), bar: clamp01(s.stress), tone: tone(s.stress) });
  rows.push({ label: 'stress lately', value: two(s.stressAvg), bar: clamp01(s.stressAvg), tone: tone(s.stressAvg) });
  rows.push({ label: 'condition', value: `${Math.round(s.cond * 100)}%`, bar: clamp01(s.cond), tone: s.cond >= 0.8 ? 'good' : s.cond >= 0.5 ? 'warn' : 'bad' });
  if (s.through) rows.push({ label: 'penned at', value: clock(s.penT) });
  else if (!s.down && !s.lost) {
    const tier = sim.penTier(s) as string;
    const pts = Math.round(sim.penBase(tier) * s.cond * sim.kindWorth(s));
    rows.push({ label: 'penned now', value: `${tier.toUpperCase()}, ${fmt(pts)} pts`, tone: tier === 'rushed' ? 'bad' : tier === 'calm' ? 'warn' : 'good' });
  }
  rows.push({ label: 'nature', value: s.wanderer ? 'a wanderer' : 'keeps with its group' });
  const mates = sheep.reduce((n, q) => n + (q.group === s.group ? 1 : 0), 0);
  rows.push({ label: 'group', value: `${s.group + 1}, ${mates} sheep` });
  if (s.kind === 'lamb' && s.mother >= 0) rows.push({ label: 'mother', value: `sheep ${s.mother + 1}` });
  const lamb = sheep.findIndex((q) => q.kind === 'lamb' && q.mother === i);
  if (lamb >= 0) rows.push({ label: 'her lamb', value: `sheep ${lamb + 1}` });
  return { kind: s.kind, name: guide?.name ?? s.kind, sub: `sheep ${i + 1} of ${sheep.length}`, rows };
}

export function sheepCardHtml(sim: FlockSim, i: number): string {
  const f = sheepFacts(sim, i);
  if (!f) return '';
  const guide = sheepGuide(sim.p as Record<string, unknown>).find((e) => e.id === f.kind);
  const rows = f.rows
    .map(
      (r) =>
        `<dt>${esc(r.label)}</dt><dd${r.tone ? ` class="${r.tone}"` : ''}>${esc(r.value)}` +
        (r.bar === undefined ? '' : `<span class="bar"><i style="width:${Math.round(r.bar * 100)}%"></i></span>`) +
        `</dd>`,
    )
    .join('');
  return (
    `<div class="head">${guide ? sheepSvg(guide) : ''}<div><h3>${esc(f.name)}${guide?.worth ? ` <b>${esc(guide.worth)}</b>` : ''}</h3><p>${esc(f.sub)}</p></div>` +
    `<button type="button" class="x" data-x aria-label="close">×</button></div><dl>${rows}</dl>`
  );
}

interface Deps {
  sim(): FlockSim;
  /** A sim point → CSS px in the stage, or null when it is off-view. */
  project(x: number, y: number): { x: number; y: number } | null;
  /** Where the view draws a sheep, in sim px. */
  where(sheep: object): { x: number; y: number };
  /** The picked sheep changed (null: none), for the view's ring. */
  onSelect(sheep: object | null): void;
}

export class SheepCard {
  private readonly el: HTMLElement;
  private sheep: object | null = null;

  constructor(
    private readonly stage: HTMLElement,
    private readonly deps: Deps,
  ) {
    this.el = stage.ownerDocument.createElement('div');
    this.el.id = 'sheep-card';
    this.el.hidden = true;
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', 'this sheep');
    this.el.addEventListener('click', (ev) => {
      if ((ev.target as HTMLElement).closest('[data-x]')) this.close();
    });
    stage.appendChild(this.el);
  }

  get isOpen(): boolean {
    return !!this.sheep;
  }

  open(i: number): void {
    const sim = this.deps.sim();
    const html = sheepCardHtml(sim, i);
    if (!html) return this.close();
    this.sheep = sim.sheep[i] as object;
    this.el.innerHTML = html;
    this.el.hidden = false;
    this.deps.onSelect(this.sheep);
    this.frame();
    console.info(`[ui] sheep card: ${i + 1} (${(sim.sheep[i] as SimSheep).kind})`);
  }

  close(): void {
    if (!this.sheep) return;
    this.sheep = null;
    this.el.hidden = true;
    this.deps.onSelect(null);
  }

  /** Once per rendered frame: the card stays beside its sheep as the camera moves; a new course closes it. */
  frame(): void {
    if (!this.sheep) return;
    if (!this.deps.sim().sheep.includes(this.sheep)) return this.close();
    const at = this.deps.where(this.sheep);
    const p = this.deps.project(at.x, at.y);
    const W = this.stage.clientWidth;
    const H = this.stage.clientHeight;
    const w = this.el.offsetWidth;
    const h = this.el.offsetHeight;
    const gap = 26;
    // beside the sheep (on whichever side has room), kept inside the stage; off-view → the stage's corner
    const px = p ? p.x : W;
    const py = p ? p.y : 0;
    const left = px + gap + w <= W - 4 ? px + gap : px - gap - w;
    const x = Math.max(4, Math.min(W - w - 4, left));
    const y = Math.max(4, Math.min(H - h - 4, py - h / 2));
    this.el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }
}
