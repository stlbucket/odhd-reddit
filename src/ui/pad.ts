import { COMMON, isPad, PADS, SPECIAL_IDS, type Control, type PadId, type SpecialId } from './controls';
import { esc } from './format';
import { drawPreview, Preview } from './preview';
import type { KV } from './records';

const PAD_KEY = 'sheep.pad.v1';
const USED = 'sheep.controlsUsed.v1';

/**
 * The command pad's look (web/sheep/lib/sheep-pad-ui.js):
 *  1 the button for the command the dog is ON is filled solid green (CSS; `.active` is toggled per frame)
 *  2 every command GIVEN — pad, key or demo — flashes its name under the camera row
 *  3 a row of icon buttons under the camera row: home (the start menu), pause, and scoring, which
 *    brings back a dismissed end card and only shows while there is one
 *  4 the nip button is only up while a nip can happen (a sheep to heel-nip, or the stand-off game's bar): as big as
 *    four command buttons, two by two, just off the left of the grid with its bottom on the grid's, flashing
 *    orange (owner 2026-11-20, the size and place 2026-11-21), on both pads
 *  5 the shepherd pad's pressure row: easy gives way to steady, then to circles (controls.ts `pressureOf`)
 *  6 until the controls popup has been opened once in this browser the `controls` button pulses green: the demo
 *    button's rule (demo.ts), in green
 *  7 the shedding toggle (owner 2026-11-21): on the inner side of that'll do's row, shepherd pad only and never on the
 *    assault. Take these, take those and get in are only offered while it is on (`shedding`). Off at the start of a visit.
 * and, since 2026-11-20, WHICH pad: arcade or shepherd (and arcold, hidden) (controls.ts), chosen in the controls popup
 * (the `controls` button beside `demo`), remembered per browser. The popup describes every button
 * and plays a small animation of what the dog does (preview.ts).
 */
/** Special commands only the shepherd pad has (owner 2026-11-21): the arcade pads never show them, in play or in the controls popup. */
const SHEPHERD_ONLY = new Set(['shedding', 'take_these', 'get_in', 'leave_these']);
/** Take this and what follows it: the shepherd pad's, and the arcold pad's only in a game of one special kind (golden, lamb, black, yearling: owner 2026-11-23). */
const TAKE_ONE = new Set(['take_this', 'turn', 'leave_it']);
export { SPECIAL_IDS, type SpecialId };
/** The longest special label, in characters (LEAVE THESE), and the width of one in em: the page's monospace letter plus the buttons' letter spacing. */
/**
 * The one mark a pad button has beside its name (owner 2026-11-30): on a flank, come by or away (and their easy
 * buttons), a small arrow going round the way the dog goes round the flock, clockwise for come by. No other button
 * has a mark: a command's key is in its tooltip and in the controls popup.
 */
export function flankIcon(cmd: string): string {
  const way = cmd.startsWith('come_by') ? 'cw' : cmd.startsWith('away') ? 'ccw' : '';
  if (!way) return '';
  return ` <svg class="flank ${way}" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.200 11.300A5 5 0 1 1 12.900 9M10.400 7.400l2.500 2.600 2.500-2.600" /></svg>`;
}

/** A special button's size as a share of two command buttons each way, and the least space between two of them (px). */
const SPECIAL_SCALE = 0.75;
const SPECIAL_GAP = 10;
const SPECIAL_LONGEST = 11;
const SPECIAL_CHAR_EM = 0.66;

export class PadUI {
  private readonly flashEl: HTMLElement;
  private readonly padEl: HTMLElement;
  readonly menuBtn: HTMLButtonElement;
  /** The pad in use. */
  id: PadId = 'arcade';
  /** Every command button now on the page (the grid's and the static ones under it). */
  buttons: HTMLButtonElement[] = [];
  private pop: HTMLElement | null = null;
  private controlsBtn: HTMLButtonElement | null = null;
  /** The name of the pad in use, in green to the right of the `controls` button. */
  private padLabel: HTMLElement | null = null;
  private used = false;
  readonly nipBtn: HTMLButtonElement;
  /** A command button of the grid (the first of its third row): the nip button is sized from it. */
  private nipAnchor: HTMLElement | null = null;
  /** Take This: in the nip button's place while a golden ewe is inside his Take This ring (two thirds of his pressure radius). */
  readonly takeThisBtn: HTMLButtonElement;
  readonly turnBtn: HTMLButtonElement;
  readonly leaveItBtn: HTMLButtonElement;
  /** The big pause button beside Turn or the nip while a confrontation's game is on (owner 2026-11-21). */
  readonly bigPauseBtn: HTMLButtonElement;
  readonly takeTheseBtn: HTMLButtonElement;
  readonly leaveTheseBtn: HTMLButtonElement;
  readonly takeThoseBtn: HTMLButtonElement;
  /** Get In (owner 2026-11-21): up while a group near the dog is flat enough to split. */
  readonly getInBtn: HTMLButtonElement;
  private readonly specials: Record<SpecialId, HTMLButtonElement>;
  /** The shedding toggle beside that'll do (shepherd pad only). */
  readonly shedBtn: HTMLButtonElement;
  private shedOn = false;
  private easyFace = 0;
  private readonly placed = new Map<HTMLElement, string>();

  constructor(
    private readonly doc: Document,
    private readonly kv: KV | null,
    /** The pads the host offers (src/ui/host.ts `padsOffered`), the default first: the player's saved choice if it is one of them. */
    readonly offered: PadId[],
    private readonly opts: { home(): void; isPaused(): boolean; togglePause(): void; assault(): boolean; target(): boolean; rams(): boolean },
  ) {
    this.flashEl = doc.createElement('div');
    this.flashEl.id = 'cmd-flash';
    doc.getElementById('center-stack')?.appendChild(this.flashEl);
    this.menuBtn = doc.getElementById('menu-btn') as HTMLButtonElement;
    this.menuBtn.addEventListener('click', () => {
      this.menuBtn.blur();
      opts.home();
    });
    this.padEl = doc.querySelector('#controls .pad') as HTMLElement;
    this.nipBtn = doc.getElementById('nip-btn') as HTMLButtonElement;
    this.takeThisBtn = doc.getElementById('take-this-btn') as HTMLButtonElement;
    this.turnBtn = doc.getElementById('turn-btn') as HTMLButtonElement;
    this.leaveItBtn = doc.getElementById('leave-it-btn') as HTMLButtonElement;
    this.bigPauseBtn = doc.getElementById('so-pause-btn') as HTMLButtonElement;
    this.takeTheseBtn = doc.getElementById('take-these-btn') as HTMLButtonElement;
    this.leaveTheseBtn = doc.getElementById('leave-these-btn') as HTMLButtonElement;
    this.takeThoseBtn = doc.getElementById('take-those-btn') as HTMLButtonElement;
    this.getInBtn = doc.getElementById('get-in-btn') as HTMLButtonElement;
    this.specials = { turn: this.turnBtn, nip: this.nipBtn, pause: this.bigPauseBtn, takeThis: this.takeThisBtn, takeThese: this.takeTheseBtn, takeThose: this.takeThoseBtn, getIn: this.getInBtn, leaveIt: this.leaveItBtn, leaveThese: this.leaveTheseBtn };
    this.shedBtn = doc.getElementById('shed-btn') as HTMLButtonElement;
    this.shedBtn.addEventListener('click', () => {
      this.shedBtn.blur();
      this.setShedding(!this.shedOn);
    });
    let saved: string | null;
    try {
      saved = kv?.getItem(PAD_KEY) ?? null;
    } catch {
      saved = null;
    }
    // a host with one pad: a pad saved before that is not brought back, and
    // the controls popup and the settings popup hide their pad pickers (game.css `html.fixed-pad`)
    this.setPad(isPad(saved) && offered.includes(saved) ? saved : (offered[0] ?? 'arcade'), false);
  }

  /** Shedding is on: take these, take those and get in can be offered. Only ever on the shepherd pad, and not on the assault (no toggle there). */
  get shedding(): boolean {
    return this.shedOn && this.id === 'shepherd' && !this.opts.assault();
  }

  /** Take this can be offered: always on the shepherd pad, on the arcade pads only in a game of one special kind. */
  get takesOne(): boolean {
    return this.id === 'shepherd' || this.opts.target();
  }

  setShedding(on: boolean): void {
    this.shedOn = on;
    this.shedBtn.setAttribute('aria-pressed', String(on));
    this.flash(on ? 'SHEDDING' : 'SHEDDING OFF');
    console.info(`[ui] shedding ${on ? 'on' : 'off'}`);
  }

  /** Lay the grid out for a pad (and remember the choice). */
  setPad(id: PadId, save = true): void {
    this.id = id;
    this.shedBtn.hidden = id !== 'shepherd';
    const pad = PADS[id];
    this.doc.body.dataset.pad = id;
    // a pad may do without that'll do (arcade: stay there is its stop)
    const recall = this.doc.querySelector<HTMLElement>('#controls > button[data-cmd="that_ll_do"]');
    if (recall) recall.hidden = !!pad.noRecall;
    this.padEl.style.gridTemplateAreas = pad.areas.map((r) => `"${r}"`).join(' ');
    this.padEl.innerHTML = pad.controls
      .map((c, i) => `<button type="button" data-cmd="${c.cmd}" data-cell="c${c.cell ?? i}" style="grid-area: c${c.cell ?? i}" title="${esc(`${c.name} — ${c.what} — ${c.keys}`)}">${c.html}${flankIcon(c.cmd)}</button>`)
      .join('');
    // on a pad with buttons of more than one row every button fills its area (the stylesheet's height is one row)
    if (pad.tall) for (const b of this.padEl.querySelectorAll<HTMLElement>('button')) b.style.cssText += 'height: auto; align-self: stretch;';
    if (pad.pressureCell === undefined) delete this.padEl.dataset.pressure;
    else {
      this.padEl.insertAdjacentHTML('beforeend', `<div class="pressure" style="grid-area: c${pad.pressureCell}" aria-hidden="true"><i></i><i></i><i></i></div>`);
      this.padEl.dataset.pressure = '0';
    }
    // the first cell of the grid's third row, or where that row is one wide button (arcade) the first cell of the first
    const cells = (pad.areas[2] ?? '').split(' ');
    const third = cells[0] === cells[1] ? pad.areas[0]?.split(' ')[0] : cells[0];
    this.nipAnchor = third ? this.padEl.querySelector<HTMLElement>(`button[data-cell="${third}"]`) : null;
    this.placed.clear();
    this.easyFace = 0;
    if (this.padLabel) this.padLabel.textContent = pad.title.toLowerCase();
    this.buttons = Array.from(this.doc.querySelectorAll<HTMLButtonElement>('#controls button[data-cmd]'));
    if (!save) return;
    try {
      this.kv?.setItem(PAD_KEY, id);
    } catch {
      /* storage refused: the choice lasts for this visit */
    }
    console.info(`[ui] pad ${id}`);
  }

  /** The `controls` button, at the end of the demo row. */
  addControlsButton(): void {
    const aux = this.doc.querySelector('#center-stack .aux');
    if (!aux) return;
    const btn = this.doc.createElement('button');
    btn.id = 'controls-btn';
    btn.type = 'button';
    btn.textContent = 'commands';
    btn.title = 'commands summary: choose the command pad and see what every command does';
    btn.addEventListener('click', () => {
      btn.blur();
      this.openControls();
    });
    try {
      this.used = this.kv?.getItem(USED) === '1';
    } catch {
      this.used = false;
    }
    if (!this.used) btn.classList.add('hint');
    aux.appendChild(btn);
    this.controlsBtn = btn;
    const label = this.doc.createElement('span');
    label.id = 'pad-name';
    label.title = 'the command pad in use';
    label.textContent = PADS[this.id].title.toLowerCase();
    aux.appendChild(label);
    this.padLabel = label;
  }

  get controlsOpen(): boolean {
    return !!this.pop;
  }

  /** The popup: pick a pad; every control with its keys, its description and a live animation. */
  openControls(): void {
    if (this.pop) return;
    if (!this.used) {
      this.used = true;
      try {
        this.kv?.setItem(USED, '1');
      } catch {
        /* storage refused: the hint stops for this session only */
      }
      this.controlsBtn?.classList.remove('hint');
    }
    const doc = this.doc;
    const held = !this.opts.isPaused(); // the course holds still while the popup is up
    if (held) this.opts.togglePause();
    const pop = doc.createElement('div');
    pop.id = 'controls-pop';
    pop.innerHTML =
      `<div class="box" role="dialog" aria-modal="true" aria-labelledby="controls-h"><div class="head"><h2 id="controls-h">Commands Summary</h2><button type="button" class="x" data-x>close <kbd>esc</kbd></button></div>` +
      `<div class="sets"></div><div class="body"><div class="list"></div>` +
      `<div class="detail"><canvas></canvas><div class="none">no animation for this one</div><h3></h3><p class="what"></p><p class="text"></p></div></div></div>`;
    doc.body.appendChild(pop);
    this.pop = pop;
    const q = <T extends HTMLElement>(sel: string) => pop.querySelector(sel) as T;
    const sets = q('.sets');
    const list = q('.list');
    const canvas = q<HTMLCanvasElement>('canvas');
    const g = canvas.getContext('2d');
    let shown: PadId = this.id;
    let controls: Control[] = [];
    let preview: Preview | null = null;

    const pick = (i: number) => {
      const c = controls[i];
      if (!c) return;
      for (const b of list.querySelectorAll('button')) b.classList.toggle('on', b.dataset.ctl === String(i));
      q('h3').innerHTML = `${esc(c.name)} <kbd>${esc(c.keys)}</kbd>`;
      q('.what').textContent = c.what;
      q('.text').textContent = c.text;
      preview = c.scene ? new Preview(c.scene) : null;
      canvas.style.display = preview ? 'block' : 'none';
      q('.none').style.display = preview ? 'none' : 'block';
    };
    const show = (id: PadId) => {
      shown = id;
      sets.innerHTML = this.offered
        .map((k) => `<button type="button" class="set${k === id ? ' on' : ''}" data-pad="${k}" aria-pressed="${k === id}"><b>${esc(PADS[k].title)}</b><i title="${k === id ? 'the pad in use' : 'use this pad'}">${k === id ? '✓' : 'use'}</i></button>`)
        .join('');
      controls = [...PADS[id].controls, ...COMMON.filter((c) => !(c.cmd === 'that_ll_do' && PADS[id].noRecall) && (c.cmd !== 'battle_stations' || this.opts.assault()) && (c.cmd !== 'heel_nip' || this.opts.rams()) && !(id !== 'shepherd' && (SHEPHERD_ONLY.has(c.cmd) || (TAKE_ONE.has(c.cmd) && !this.opts.target()))))];
      list.innerHTML = controls.map((c, i) => `<button type="button" data-ctl="${i}"><b>${esc(c.name)}</b><kbd>${esc(c.keys)}</kbd><span>${esc(c.what)}</span></button>`).join('');
      list.scrollTop = 0;
      pick(0);
    };

    let last = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = (now - last) / 1000;
      last = now;
      if (!preview || !g) return;
      preview.advance(dt);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (!w || !h) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawPreview(g, preview, w, h);
    };
    const close = () => {
      if (!this.pop) return;
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', key, true);
      pop.remove();
      this.pop = null;
      if (held && this.opts.isPaused()) this.opts.togglePause();
    };
    const key = (ev: KeyboardEvent) => {
      // the popup owns the keyboard while it is up: no command reaches the dog behind it
      ev.stopImmediatePropagation();
      if (ev.key === 'Escape') return close();
      if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return;
      ev.preventDefault();
      const on = list.querySelector<HTMLElement>('button.on');
      const i = Math.max(0, Math.min(controls.length - 1, Number(on?.dataset.ctl ?? 0) + (ev.key === 'ArrowDown' ? 1 : -1)));
      pick(i);
      list.querySelector<HTMLElement>(`button[data-ctl="${i}"]`)?.scrollIntoView({ block: 'nearest' });
    };
    window.addEventListener('keydown', key, true);
    pop.addEventListener('click', (ev) => {
      const t = ev.target as HTMLElement;
      if (t === pop || t.closest('[data-x]')) return close();
      const set = t.closest<HTMLElement>('button[data-pad]');
      if (set && isPad(set.dataset.pad) && this.offered.includes(set.dataset.pad)) {
        if (set.dataset.pad !== this.id) this.setPad(set.dataset.pad);
        if (set.dataset.pad !== shown || !set.classList.contains('on')) show(set.dataset.pad);
        return;
      }
      const ctl = t.closest<HTMLElement>('button[data-ctl]');
      if (ctl) pick(Number(ctl.dataset.ctl));
    });
    show(this.id);
    raf = requestAnimationFrame(frame);
  }

  /** The arcade pad's Easy button reads easy or steady (format.ts `arcadeLevel`); other pads have no such faces. */
  setEasyFace(level: number): void {
    const faces = PADS[this.id].easyFaces;
    if (!faces || this.easyFace === level) return;
    this.easyFace = level;
    const btn = this.padEl.querySelector<HTMLElement>('button[data-cmd="easy"]');
    if (btn) {
      btn.innerHTML = faces[level] ?? faces[0]!;
      btn.dataset.level = String(level); // (game.css: on steady, level 2, its green is darker)
    }
  }

  /** The pressure row's level (controls.ts `pressureOf`); the CSS swaps easy, steady and the circles on it. */
  setPressure(level: number): void {
    if (this.padEl.dataset.pressure === undefined || this.padEl.dataset.pressure === String(level)) return;
    this.padEl.dataset.pressure = String(level);
  }

  /**
   * The special buttons (nip, take this, turn, leave it, take these, take those, get in, leave these) are only up while their action is on offer.
   * Each is three quarters of two command buttons wide and high, bottoms level with the grid, a gap between them. `on` lists the ones to show, in order: the
   * first sits beside the grid on the side away from the screen's edge, the next beside that one, going away from the pad
   * (owner 2026-11-21: Take This and Take These can be up together). Every other one is hidden.
   */
  special(id: SpecialId): HTMLButtonElement {
    return this.specials[id];
  }

  showSpecials(on: SpecialId[]): void {
    for (const id of SPECIAL_IDS) {
      const slot = on.indexOf(id);
      this.place(this.specials[id], slot, on.includes('nip'));
    }
  }

  /** `corner`: the stand-off game on the upright page, where the nip has a top corner of the pasture and the bar the other. */
  private place(btn: HTMLButtonElement, slot: number, corner = false): void {
    const on = slot >= 0;
    btn.hidden = !on;
    const cell = on ? this.nipAnchor?.getBoundingClientRect() : null;
    if (!cell) return;
    const padLeft = this.doc.body.classList.contains('pad-left');
    const grid = this.padEl.getBoundingClientRect();
    const cs = getComputedStyle(this.padEl);
    const gapX = parseFloat(cs.columnGap) || 0;
    const gapY = parseFloat(cs.rowGap) || 0;
    // three quarters of two command buttons each way, with a clear gap between one and the next (owner 2026-11-21)
    const row = Math.min(cell.height, parseFloat(cs.gridAutoRows) || cell.height); // (the anchor may be a button two rows high)
    const w = Math.round((cell.width * 2 + gapX) * SPECIAL_SCALE);
    const h = Math.round((row * 2 + gapY) * SPECIAL_SCALE);
    const gap = Math.max(gapX, SPECIAL_GAP);
    const out = slot * (w + gap); // how far out from the grid this slot starts
    // the upright page (game.css `html.upright`): the pad fills the width of the page, so the specials go in a row
    // under it, along the top of the pasture, from the left
    const upright = this.doc.documentElement.classList.contains('upright');
    const under = upright ? (this.doc.getElementById('stage')?.getBoundingClientRect().top ?? grid.bottom) + 8 : 0;
    let x = Math.round(upright ? grid.left + out : padLeft ? grid.right + gap + out : grid.left - gap - w - out);
    let y = Math.round(upright ? under : grid.bottom - h);
    // the stand-off game on the upright page (owner 2026-11-23): the nip in the pasture's upper right (upper left with
    // the controls reversed), the big pause under it, and the bar in the other top corner, as wide as what is left
    // (game.css `html.upright #standoff` reads the two properties)
    const stage = upright && corner ? this.doc.getElementById('stage')?.getBoundingClientRect() : null;
    if (stage) {
      x = Math.round(padLeft ? stage.left + 8 : stage.right - 8 - w);
      y = Math.round(stage.top + 8 + slot * (h + gap));
      const root = this.doc.documentElement.style;
      root.setProperty('--so-top', `${Math.round(stage.top + 8)}px`);
      root.setProperty('--so-w', `${Math.max(120, Math.round(stage.width - w - 24))}px`);
    }
    const at = `${x},${y},${w},${h}`;
    if (at === this.placed.get(btn)) return;
    this.placed.set(btn, at);
    btn.style.left = `${x}px`;
    btn.style.top = `${y}px`;
    btn.style.width = `${w}px`;
    btn.style.height = `${h}px`;
    // the lettering never outgrows the button (owner 2026-11-21): the stylesheet's size, or less where the button is
    // narrower than the longest label, LEAVE THESE, needs at that size. The same for every special button, so they match.
    btn.style.fontSize = '';
    const css = parseFloat(getComputedStyle(btn).fontSize) || 19;
    const fit = Math.floor((w - 12) / (SPECIAL_LONGEST * SPECIAL_CHAR_EM)); // (the key hint is on its own line under the label)
    if (fit < css) btn.style.fontSize = `${Math.max(8, fit)}px`;
  }

  flash(text: string): void {
    const el = this.flashEl;
    el.textContent = text;
    el.classList.remove('go');
    void el.offsetWidth;
    el.classList.add('go'); // restart the animation
  }
}
