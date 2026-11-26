import type { Session } from '../game/session';
import { COMMAND_NAMES, esc } from './format';
import type { KV } from './records';

/**
 * DEMO MODE (web/sheep/lib/sheep-demo-ui.js), the page half of the AutoHandler (sim/auto.ts):
 * a `demo ▶` button beside reseed (and the A key). While it is on, the session's AutoHandler
 * issues the dog's commands through sim.setCommand — exactly what the pad sends — so the pad's
 * own highlight follows him, and a line on the stage says what he is doing and why. Any command
 * from the player hands the dog straight back. Until demo has been used once in this browser the
 * button pulses blue. What remembers a first visit is here too.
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

  /** This browser has not had its first-visit popup (the tutorial's, replay.ts `offer`). One that cannot remember it never has one. */
  newHere(): boolean {
    try {
      return !!this.kv && this.kv.getItem(WELCOMED) !== '1';
    } catch {
      return false;
    }
  }

  /** The first-visit popup went up: once per browser. */
  seen(): void {
    try {
      this.kv?.setItem(WELCOMED, '1');
    } catch {
      /* storage refused: it may come up again */
    }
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
