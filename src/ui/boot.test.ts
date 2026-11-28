import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BOOT_CREEP, BootCount, barPercent } from './boot';

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');
/** The loading screen's markup in a page: the `#boot` block, with its indentation taken off. */
const bootOf = (page: string): string => {
  const from = page.indexOf('<div id="boot"');
  const to = page.indexOf('still loading');
  expect(from).toBeGreaterThan(0);
  expect(to).toBeGreaterThan(from);
  return page.slice(from, page.indexOf('</div>', page.indexOf('</div>', to) + 1)).replace(/\s+/g, ' ');
};

/** The loading screen (reddit/docs/plan.md, M9). */
describe('the loading bar', () => {
  it('stands at the creep until a file is in, then fills file by file to the end', () => {
    expect(barPercent(0, 0)).toBe(BOOT_CREEP);
    expect(barPercent(0, 21)).toBe(BOOT_CREEP);
    expect(barPercent(21, 21)).toBe(100);
    expect(barPercent(30, 21)).toBe(100);
    const steps = Array.from({ length: 22 }, (_, n) => barPercent(n, 21));
    for (let n = 1; n < steps.length; n++) expect(steps[n]!).toBeGreaterThan(steps[n - 1]!);
  });

  it('counts what is expected and what has arrived, and never goes back', () => {
    const shown: number[] = [];
    const count = new BootCount((p) => shown.push(p));
    expect(shown).toEqual([BOOT_CREEP]);
    count.expect(1);
    count.expect(20);
    for (let n = 0; n < 10; n++) count.arrived();
    const half = count.percent;
    expect(half).toBeCloseTo(BOOT_CREEP + ((100 - BOOT_CREEP) * 10) / 21, 6);
    count.expect(40); // more to wait for: the bar holds where it is
    expect(count.percent).toBe(half);
    for (let n = 0; n < 51; n++) count.arrived();
    expect(count.percent).toBe(100);
    for (let n = 1; n < shown.length; n++) expect(shown[n]!).toBeGreaterThan(shown[n - 1]!);
  });
});

describe('the loading screen in the page', () => {
  const page = read('../../index.html');
  const css = read('./boot.css');

  it('is in the page as it arrives, with the name, the bar and both lines, and no inline script or style', () => {
    expect(page).toMatch(/<html lang="en" class="booting">/);
    const boot = bootOf(page);
    expect(boot).toContain('A Flock to Talk About');
    expect(boot).toContain('id="boot-creep"');
    expect(boot).toContain('id="boot-count"');
    expect(boot).toContain('>loading…<');
    expect(boot).toContain('>still loading… a slow connection<');
    expect(boot).not.toMatch(/style=|<script/);
  });

  it('shows only while the page is booting, creeps to the same share the count starts from, and says slow after 10 s', () => {
    expect(css).toContain('#boot { display: none; }');
    expect(css).toMatch(/html\.booting #boot \{[^}]*display: flex/);
    expect(css).toContain(`to { width: ${BOOT_CREEP}%; }`);
    expect(css).toMatch(/#boot-slow \{[^}]*opacity: 0;[^}]*animation: boot-slow [^;]* 10s forwards/);
  });

  it("Reddit's hand-over page shows the same screen: the same markup, the same stylesheet", () => {
    const handover = read('../../reddit/app/src/client/game.html');
    expect(handover).toMatch(/<html lang="en" class="booting">/);
    expect(bootOf(handover)).toBe(bootOf(page));
    expect(read('../../reddit/app/src/client/game.ts')).toContain("import '../../../../src/ui/boot.css';");
  });

  it('a failed start takes the screen away, so the error box is not behind it', () => {
    const main = read('../main.ts');
    const failed = main.slice(main.indexOf('start().catch'));
    expect(failed).toContain("classList.remove('booting')");
    expect(main).toContain('loadModels(loaders, renderer, boot)');
  });
});
