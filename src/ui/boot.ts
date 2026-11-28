/**
 * The loading screen (plan M9): what shows from the moment the page's stylesheet is in until the pasture has been
 * drawn (`html.booting`, index.html; taken off by main.ts). The sheep, the game's name, a thin bar and `loading…`.
 *
 * The bar has two parts. While the scripts download nothing can be counted, so the stylesheet alone creeps it to
 * `BOOT_CREEP` (boot.css). Once the game's script runs, the files it waits for are counted here as each arrives
 * (18 models, 2 textures, the sound list) and fill the rest. Files, not bytes: not every server sends sizes.
 * A load that takes longer than 10 s says so in one line, `still loading… a slow connection`: that is the stylesheet's
 * too (an animation's delay), so it shows even when the script itself is what is slow.
 */

/** The share of the bar the stylesheet creeps over while the scripts download, in percent (boot.css `boot-creep`). */
export const BOOT_CREEP = 30;

/** A sink for what is being waited for: `expect` before the files are asked for, `arrived` as each one is in. */
export interface BootSink {
  expect(files: number): void;
  arrived(): void;
}

/** How far the bar is, in percent, with `done` of `total` counted files in. It never passes 100. */
export function barPercent(done: number, total: number): number {
  if (!(total > 0)) return BOOT_CREEP;
  const share = Math.min(1, Math.max(0, done / total));
  return BOOT_CREEP + (100 - BOOT_CREEP) * share;
}

/** The count behind the bar. `show` is given the bar's percent each time it grows; it is never given less than before. */
export class BootCount implements BootSink {
  private total = 0;
  private done = 0;
  private shown = 0;

  constructor(private readonly show: (percent: number) => void) {
    this.tell();
  }

  expect(files: number): void {
    this.total += Math.max(0, files);
    this.tell();
  }

  arrived(): void {
    this.done += 1;
    this.tell();
  }

  /** The bar's percent as last shown. */
  get percent(): number {
    return this.shown;
  }

  private tell(): void {
    const p = barPercent(this.done, this.total);
    if (p <= this.shown) return; // more files expected later must not take the bar back
    this.shown = p;
    this.show(p);
  }
}

/** The count wired to the page's bar (`#boot-count`, index.html). A page without one counts and shows nothing. */
export function installBoot(doc: Document): BootCount {
  const fill = doc.getElementById('boot-count');
  const bar = doc.getElementById('boot-bar');
  return new BootCount((percent) => {
    if (fill) fill.style.width = `${percent.toFixed(1)}%`;
    bar?.setAttribute('aria-valuenow', String(Math.round(percent)));
  });
}
