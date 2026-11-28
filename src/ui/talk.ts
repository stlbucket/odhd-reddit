import { esc } from './format';

/**
 * Speech bubbles over people on the field (owner 2026-11-21): a gate friend's word as her sheep is penned, and
 * the shepherd's answer a second later. A bubble follows its speaker as the camera moves and fades by itself.
 */
interface Bubble {
  el: HTMLElement;
  at: () => { x: number; y: number } | null;
  /** performance.now() ms: when it shows, and when it goes. */
  from: number;
  until: number;
}

export class TalkUI {
  private readonly layer: HTMLElement;
  private bubbles: Bubble[] = [];

  constructor(private readonly stage: HTMLElement) {
    this.layer = stage.ownerDocument.createElement('div');
    this.layer.id = 'talk';
    stage.appendChild(this.layer);
  }

  /**
   * `name` says `text`. `at`: where the top of her head is on the stage, in CSS px (null: off view), asked every frame.
   * `delay` and `life` are seconds.
   */
  say(name: string, text: string, at: () => { x: number; y: number } | null, delay = 0, life = 4): void {
    const el = this.stage.ownerDocument.createElement('div');
    el.className = 'bubble';
    el.hidden = true;
    el.innerHTML = `<b>${esc(name)}</b>${esc(text)}`;
    this.layer.appendChild(el);
    const from = performance.now() + delay * 1000;
    this.bubbles.push({ el, at, from, until: from + life * 1000 });
    console.info(`[ui] talk: ${name}: ${text}`);
  }

  clear(): void {
    for (const b of this.bubbles) b.el.remove();
    this.bubbles = [];
  }

  /** Once per rendered frame. */
  frame(): void {
    if (!this.bubbles.length) return;
    const t = performance.now();
    const W = this.stage.clientWidth;
    this.bubbles = this.bubbles.filter((b) => {
      if (t >= b.until) { b.el.remove(); return false; }
      const p = t >= b.from ? b.at() : null;
      b.el.hidden = !p;
      if (p) {
        const w = b.el.offsetWidth;
        const x = Math.max(4, Math.min(W - w - 4, p.x - w / 2));
        const y = Math.max(4, p.y - b.el.offsetHeight - 10);
        b.el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
        b.el.style.opacity = String(Math.min(1, (t - b.from) / 150, (b.until - t) / 400));
      }
      return true;
    });
  }
}
