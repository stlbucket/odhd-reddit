import type { Session } from '../game/session';
import { COMMAND_NAMES, esc } from './format';
import type { KV } from './records';

/**
 * DEMO MODE (web/sheep/lib/sheep-demo-ui.js), the page half of the AutoHandler (sim/auto.ts):
 * a `demo ▶` button beside reseed (and the A key). While it is on, the session's AutoHandler
 * issues the dog's commands through sim.setCommand — exactly what the pad sends — so the pad's
 * own highlight follows him, and a line on the stage says what he is doing and why. Any command
 * from the player hands the dog straight back. Until demo has been used once in this browser the
 * button pulses blue; the first visit gets a welcome popup (once per browser).
 * A run the demo touched is never saved (Session.demoRun).
 */
const USED = 'sheep.demoUsed.v1';
const WELCOMED = 'sheep.welcomed.v1';

export class DemoUI {
  private readonly btn: HTMLButtonElement | null = null;
  private readonly sayEl: HTMLElement;
  private readonly exitBtn: HTMLButtonElement;
  private used = false;
  private lastCmd = '';
  private pulse = 0;
  private sayHtml = '';

  constructor(
    private readonly doc: Document,
    private readonly session: Session,
    private readonly kv: KV | null,
    private readonly pause: { isPaused(): boolean; toggle(): void },
    /** The controls popup (pad.ts): the welcome popup's green button opens it, `maybe later` pulses its button too. */
    private readonly controls: { open(): void; burst(): void } = { open: () => {}, burst: () => {} },
  ) {
    try {
      this.used = kv?.getItem(USED) === '1';
    } catch {
      this.used = false;
    }
    this.sayEl = doc.createElement('div');
    this.sayEl.id = 'demo-say';
    doc.getElementById('stage')?.appendChild(this.sayEl);
    // the upright page has no demo button to switch it off with (game.css hides it): a faint one floats over the field
    this.exitBtn = doc.createElement('button');
    this.exitBtn.id = 'demo-exit';
    this.exitBtn.type = 'button';
    this.exitBtn.textContent = 'exit demo';
    this.exitBtn.addEventListener('click', () => this.set(false));
    doc.getElementById('stage')?.appendChild(this.exitBtn);
    const aux = doc.querySelector('#center-stack .aux');
    if (aux) {
      const btn = doc.createElement('button');
      btn.id = 'demo-btn';
      btn.type = 'button';
      btn.textContent = 'demo ▶';
      btn.title = 'demo mode — the dog works the course by himself and the pad lights the command he is on. Any command of yours takes him back — A';
      btn.addEventListener('click', () => {
        this.toggle();
        btn.blur();
      });
      if (!this.used) btn.classList.add('hint');
      aux.appendChild(btn);
      this.btn = btn;
    }
    // the player takes the dog back: a pad button (capture phase — before the page's own handlers)
    doc.addEventListener(
      'click',
      (ev) => {
        if (this.on && ev.isTrusted && (ev.target as HTMLElement).closest?.('#controls button[data-cmd]')) this.set(false);
      },
      true,
    );
  }

  get on(): boolean {
    return this.session.demo;
  }

  private markUsed(): void {
    this.used = true;
    try {
      this.kv?.setItem(USED, '1');
    } catch {
      /* storage refused: the hint stops for this session only */
    }
    this.btn?.classList.remove('hint');
  }

  set(v: boolean): void {
    this.session.setDemo(v);
    if (v && !this.used) this.markUsed();
    if (this.btn) {
      this.btn.classList.toggle('active', v);
      this.btn.textContent = v ? 'demo ■' : 'demo ▶';
    }
    this.sayEl.style.display = v ? 'block' : 'none';
    this.exitBtn.classList.toggle('on', v);
    if (!v) for (const b of this.doc.querySelectorAll('#controls button.demo-pulse')) b.classList.remove('demo-pulse');
  }

  toggle(): void {
    this.set(!this.on);
  }

  /** A key: arrows / Enter take the dog back, A toggles demo. True when used. */
  key(ev: KeyboardEvent): boolean {
    if (this.on && (ev.key.startsWith('Arrow') || ev.key === 'Enter')) {
      this.set(false);
      return false; // the page still issues the command
    }
    if (ev.key.toLowerCase() === 'a' && !ev.metaKey && !ev.ctrlKey && !ev.altKey) {
      this.toggle();
      return true;
    }
    return false;
  }

  /** Once per browser: written before it goes up; a browser that cannot remember it never sees it. */
  private firstVisit(): boolean {
    try {
      if (!this.kv || this.kv.getItem(WELCOMED) === '1') return false;
      this.kv.setItem(WELCOMED, '1');
      return this.kv.getItem(WELCOMED) === '1';
    } catch {
      return false;
    }
  }

  private burst(): void {
    const btn = this.btn;
    if (!btn) return;
    btn.classList.add('burst');
    const done = () => btn.classList.remove('burst');
    btn.addEventListener('animationend', done, { once: true });
    setTimeout(done, 5000);
  }

  /** What the welcome popup's fourth button opens (the `?` popup of old: the cast, or how a target game is played). Set by the page (app.ts). */
  guide: { label(): string; open(): void } | null = null;

  /**
   * The welcome popup: offers the demo, the controls popup, the guide, or `maybe later` (which pulses the demo button
   * five times). It comes up by itself on a first visit, and `again` brings it back any time: it is the help popup
   * too (the `?` button, owner 2026-11-23).
   */
  welcome(again = false): void {
    if (!this.btn || this.doc.getElementById('welcome')) return;
    if (again) this.firstVisit(); // seen now, however it was reached
    else if (!this.firstVisit()) return;
    const held = !this.pause.isPaused(); // hold the course while the popup is up
    if (held) this.pause.toggle();
    const w = this.doc.createElement('div');
    w.id = 'welcome';
    w.innerHTML = `<div class="box" role="dialog" aria-modal="true" aria-labelledby="welcome-h"><h2 id="welcome-h">Welcome to One Dude and His Dog</h2>
      <p>Command the dog round the flock and take every sheep out of the pasture through the gate. New here? Watch the dog work a course by himself first.</p>
      <div class="row"><button class="go" id="welcome-demo">watch the demo</button><button class="go controls" id="welcome-controls">see the controls</button>${this.guide ? `<button id="welcome-guide">${esc(this.guide.label())}</button>` : ''}<button id="welcome-later">${again ? 'close' : 'maybe later'}</button></div></div>`;
    this.doc.body.appendChild(w);
    const close = (then: 'demo' | 'controls' | 'guide' | 'later') => {
      if (!w.parentNode) return;
      w.remove();
      window.removeEventListener('keydown', key, true);
      if (held && this.pause.isPaused()) this.pause.toggle();
      if (then === 'demo') this.set(true);
      else if (then === 'controls') this.controls.open(); // it holds the course itself while it is up
      else if (then === 'guide') this.guide?.open(); // and so does the guide
      else if (!again) {
        this.burst();
        this.controls.burst();
      }
    };
    const key = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.stopImmediatePropagation();
        close('later');
      }
    };
    window.addEventListener('keydown', key, true);
    w.querySelector<HTMLButtonElement>('#welcome-demo')!.addEventListener('click', () => close('demo'));
    w.querySelector<HTMLButtonElement>('#welcome-controls')!.addEventListener('click', () => close('controls'));
    w.querySelector<HTMLButtonElement>('#welcome-guide')?.addEventListener('click', () => close('guide'));
    w.querySelector<HTMLButtonElement>('#welcome-later')!.addEventListener('click', () => close('later'));
    w.querySelector<HTMLButtonElement>('#welcome-demo')!.focus();
  }

  /** Once per rendered frame: the readout + a pulse on the pad button whenever the command changes. */
  frame(): void {
    if (!this.on) return;
    const d = this.session.sim.dog;
    const cmd = d.command + (d.flankEasy ? '_easy' : '');
    if (cmd !== this.lastCmd) {
      this.lastCmd = cmd;
      this.pulse = performance.now() + 450;
    }
    const lit = performance.now() < this.pulse;
    for (const b of this.doc.querySelectorAll('#controls button[data-cmd]')) b.classList.toggle('demo-pulse', lit && b.classList.contains('active'));
    const html = `<b>DEMO</b><span class="cmd">${COMMAND_NAMES[d.command as string] ?? esc(d.command)}</span>${esc(this.session.auto.say)}`;
    if (html !== this.sayHtml) {
      this.sayHtml = html;
      this.sayEl.innerHTML = html;
    }
  }
}
