/**
 * The dog pad's look (web/sheep/lib/sheep-pad-ui.js):
 *  1 the button for the command the dog is ON is filled solid green (CSS; `.active` is toggled per frame)
 *  2 every command GIVEN — pad, key or demo — flashes its name under the camera row
 *  3 a `home` button back to the start menu, and a `scoring` button that brings back a dismissed
 *    end card, stacked with the pause button beside the pad (drawer closed) or by the centre stack
 *  4 the heel-nip button is only up while a nip can happen
 */
export class PadUI {
  private readonly flashEl: HTMLElement;
  readonly menuBtn: HTMLButtonElement;
  readonly scoreBtn: HTMLButtonElement;

  constructor(
    private readonly doc: Document,
    opts: { home(): void; reopenScore(): void },
  ) {
    this.flashEl = doc.createElement('div');
    this.flashEl.id = 'cmd-flash';
    doc.getElementById('center-stack')?.appendChild(this.flashEl);
    const stage = doc.getElementById('stage')!;
    this.menuBtn = doc.createElement('button');
    this.menuBtn.id = 'menu-btn';
    this.menuBtn.type = 'button';
    this.menuBtn.textContent = 'home';
    this.menuBtn.title = 'back to the start menu — pick a mode';
    this.menuBtn.addEventListener('click', () => {
      this.menuBtn.blur();
      opts.home();
    });
    this.scoreBtn = doc.createElement('button');
    this.scoreBtn.id = 'score-btn';
    this.scoreBtn.type = 'button';
    this.scoreBtn.textContent = 'scoring';
    this.scoreBtn.title = 'show the scoring for the run you just finished';
    this.scoreBtn.addEventListener('click', () => opts.reopenScore());
    stage.append(this.menuBtn, this.scoreBtn);
    const place = () => this.place();
    place();
    requestAnimationFrame(place);
    setTimeout(place, 400); // again once the score block and the mode buttons have laid out
    new ResizeObserver(place).observe(stage);
    window.addEventListener('resize', place);
    new MutationObserver(place).observe(doc.body, { attributes: true, attributeFilter: ['class'] }); // the drawer opening / closing moves pause
  }

  flash(text: string): void {
    const el = this.flashEl;
    el.textContent = text;
    el.classList.remove('go');
    void el.offsetWidth;
    el.classList.add('go'); // restart the animation
  }

  /** Beside the pad's pause button (drawer closed): home above it, scoring below; else by the centre stack. */
  place(): void {
    const doc = this.doc;
    const stage = doc.getElementById('stage');
    const row = doc.querySelector<HTMLElement>('#center-stack .aux');
    const wide = doc.getElementById('cam-bar') ?? row;
    if (!stage || !row || !wide) return;
    const pause = doc.getElementById('pause-btn');
    const pr = pause && doc.body.classList.contains('drawer-closed') ? pause.getBoundingClientRect() : null;
    const both = [this.menuBtn, this.scoreBtn];
    if (pause && pr && pr.width > 0) {
      const sb = stage.getBoundingClientRect();
      const px = sb.left + stage.clientLeft;
      const py = sb.top + stage.clientTop;
      const pcs = getComputedStyle(pause);
      const gap = parseFloat(getComputedStyle(pause.parentElement!).getPropertyValue('--pad-g')) || 6;
      for (const b of both) {
        b.classList.add('by-pause');
        b.style.left = `${(pr.left - px).toFixed(1)}px`;
        b.style.width = `${pr.width.toFixed(1)}px`;
        b.style.height = `${pr.height.toFixed(1)}px`;
        b.style.fontSize = pcs.fontSize;
        b.style.borderRadius = pcs.borderRadius;
      }
      this.menuBtn.style.top = `${(pr.top - py - pr.height - gap).toFixed(1)}px`;
      this.scoreBtn.style.top = `${(pr.bottom - py + gap).toFixed(1)}px`;
      return;
    }
    for (const b of both) {
      b.classList.remove('by-pause');
      b.style.width = b.style.height = b.style.fontSize = b.style.borderRadius = '';
    }
    const s = stage.getBoundingClientRect();
    const r = row.getBoundingClientRect();
    const w = wide.getBoundingClientRect();
    const ox = s.left + stage.clientLeft;
    const oy = s.top + stage.clientTop;
    let edge = 8;
    const hud = doc.getElementById('score-hud');
    if (hud) {
      const cs = getComputedStyle(hud);
      const min = hud.offsetLeft + (parseFloat(cs.minWidth) || 0) + (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
      edge = Math.max(min, Math.min(hud.getBoundingClientRect().right - ox, min + 40));
    }
    this.menuBtn.style.left = `${((edge + (w.left - ox)) / 2).toFixed(1)}px`;
    this.menuBtn.style.top = `${(r.top - oy).toFixed(1)}px`;
    this.scoreBtn.style.left = this.menuBtn.style.left;
    this.scoreBtn.style.top = `${(r.top - oy + (this.menuBtn.offsetHeight || 24) + 4).toFixed(1)}px`;
  }
}
