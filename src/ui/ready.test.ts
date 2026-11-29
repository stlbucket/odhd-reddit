import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAY_SAID, ReadyUI } from './ready';

/** The `ready to play today's run?` popup (owner 2026-11-27; `watch tutorial`, 2026-11-29), on as much of a document as it touches. */
describe("the ready popup", () => {
  beforeEach(() => vi.stubGlobal('window', { addEventListener: () => {}, removeEventListener: () => {} }));
  afterEach(() => vi.unstubAllGlobals());

  function made() {
    const clicks: Record<string, () => void> = {};
    const day = { textContent: '', hidden: false };
    const el = (sel: string) => (sel === '.day' ? day : { addEventListener: (_: string, f: () => void) => (clicks[sel] = f), focus: () => {} });
    const pop = { id: '', hidden: false, innerHTML: '', querySelector: el };
    const doc = { createElement: () => pop, body: { appendChild: () => {} } } as unknown as Document;
    const said: string[] = [];
    const ui = new ReadyUI(doc, { play: () => said.push('play'), tutorial: () => said.push('tutorial') });
    return { ui, pop, day, said, press: (sel: string) => clicks[sel]!() };
  }

  it('asks, names the day, and has two ways out: play, and watch tutorial', () => {
    const t = made();
    expect(t.pop.innerHTML).toContain('id="ready-yes" class="go">play today\'s run</button><button type="button" id="ready-tutorial">watch tutorial</button>');
    t.ui.open('Day #3 · Sun 29 Nov');
    expect([t.ui.isOpen, t.day.textContent]).toEqual([true, 'Day #3 · Sun 29 Nov']);
    t.press('#ready-tutorial');
    expect([t.ui.isOpen, t.said]).toEqual([false, ['tutorial']]); // the popup is down and the run is owed
    t.ui.open('Day #3 · Sun 29 Nov'); // asked again, by the play button or `+`, once the tutorial is over
    t.press('#ready-yes');
    expect([t.ui.isOpen, t.said]).toEqual([false, ['tutorial', 'play']]);
    expect(PLAY_SAID).toBe("play today's run");
  });
});
