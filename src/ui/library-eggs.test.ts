import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { modeParams } from '../game/modes';
import { RECORDING_KIND, type ListedRecording } from '../game/recording';
import { Session } from '../game/session';
import { CourseBests, LibraryUI, TOUR_SAID, type LibraryHost } from './library';

/** A popup element and a document, as much of each as the library's popup touches. */
type Click = (ev: { target: unknown }) => void;
function fakeDoc(): { doc: Document; click: (target: unknown) => void } {
  let onClick: Click = () => {};
  const cls = new Set<string>();
  const pop = { id: '', hidden: false, innerHTML: '', addEventListener: (_: string, f: Click) => (onClick = f), querySelector: () => null, classList: { toggle: (c: string, on: boolean) => (on ? cls.add(c) : cls.delete(c)), contains: (c: string) => cls.has(c) } };
  const doc = { createElement: () => pop, body: { appendChild: () => {} } } as unknown as Document;
  return { doc, click: (target) => onClick({ target }) };
}

/** A click on an easter egg's button: `closest` finds the button for the egg's selector alone. */
const eggButton = (egg: string): unknown => ({ id: '', closest: (sel: string) => (sel === 'button[data-egg]' ? { dataset: { egg } } : null) });

describe('the library popup’s easter eggs', () => {
  beforeEach(() => vi.stubGlobal('window', { addEventListener: () => {}, removeEventListener: () => {} }));
  afterEach(() => vi.unstubAllGlobals());

  function opened(pausedBefore: boolean): { click: (target: unknown) => void; paused: () => boolean; begun: string[] } {
    let paused = pausedBefore;
    const begun: string[] = [];
    const host = { isPaused: () => paused, togglePause: () => (paused = !paused), begin: (egg: string) => begun.push(`${egg}:${paused ? 'paused' : 'running'}`) } as unknown as LibraryHost;
    const { doc, click } = fakeDoc();
    const ui = new LibraryUI(doc, {} as CourseBests, host);
    ui.open([]);
    expect(paused).toBe(true); // the game is held while the popup is up
    return { click, paused: () => paused, begun };
  }

  it('has three tabs, library, cast and credits, and opens on the library each time', () => {
    const { doc, click } = fakeDoc();
    const pop = doc.createElement('div');
    const host = { isPaused: () => true, togglePause: () => {}, params: () => modeParams('pasture', 1) } as unknown as LibraryHost;
    const ui = new LibraryUI(doc, {} as CourseBests, host);
    const tabButton = (tab: string): unknown => ({ id: '', closest: (sel: string) => (sel === 'button[data-tab]' ? { dataset: { tab } } : null) });
    ui.open([]);
    expect(pop.innerHTML).toContain('data-tab="library" aria-selected="true"');
    expect(pop.innerHTML).toContain('<table>');
    click(tabButton('cast'));
    expect(pop.innerHTML).toContain('data-tab="cast" aria-selected="true"');
    expect(pop.innerHTML).toContain('<h3>Doug</h3>');
    expect(pop.innerHTML).not.toContain('<table>');
    expect(pop.innerHTML).toContain('data-egg="corgi"'); // the foot of the popup is the same on both tabs
    click(tabButton('credits'));
    expect(pop.innerHTML).toContain('data-tab="credits" aria-selected="true"');
    expect(pop.innerHTML).toContain('by Function Bucket');
    expect(pop.innerHTML).not.toContain('<h3>Doug</h3>');
    expect(pop.innerHTML).toContain('data-egg="corgi"');
    expect(ui.isOpen).toBe(true);
    ui.close();
    ui.open([]);
    expect(pop.innerHTML).toContain('<table>');
  });

  it.each(['corgi', 'pug'])('%s mode begins unpaused', (egg) => {
    const g = opened(false);
    g.click(eggButton(egg));
    expect(g.begun).toEqual([`${egg}:running`]);
    expect(g.paused()).toBe(false);
  });

  it('begins unpaused even when the player had paused before opening the library', () => {
    const g = opened(true);
    g.click(eggButton('corgi'));
    expect(g.begun).toEqual(['corgi:running']);
  });

  describe('the tour after the first tutorial', () => {
    /** One recorded game, so the library has a row with a `tutorial` button. */
    function game(): ListedRecording {
      const run = new Session('pasture', 1, true);
      run.issue('come_by');
      run.runTicks(30);
      run.finishRun();
      return { kind: RECORDING_KIND, log: run.lastRun!.log, fingerprint: run.lastRun!.fingerprint, note: '', id: 'g', title: 'g' };
    }
    function toured(tour: 'open' | 'gated') {
      const played: string[] = [];
      const host = { isPaused: () => true, togglePause: () => {}, rank: () => 'Drover', playAs: (_: unknown, as: string) => played.push(as) } as unknown as LibraryHost;
      const { doc, click } = fakeDoc();
      const pop = doc.createElement('div');
      const ui = new LibraryUI(doc, new CourseBests(null), host);
      ui.open([game()], tour);
      return { ui, pop, click, played };
    }
    const button = (id: string, as?: string): unknown => ({ id, closest: (sel: string) => (as && sel.includes('button[data-as]') ? { dataset: { as, id: 'g' } } : null) });

    it('pulses every tutorial button, says the tutorials are always here, and takes no press but `got it`', () => {
      const t = toured('open');
      expect(t.pop.innerHTML).toContain('data-as="tutorial" data-id="g" title="the recorded game, stopping at each command for you to press it" class="coach-press"');
      expect(t.pop.innerHTML.match(/coach-press/g)).toHaveLength(1); // demo, watch and play do not pulse
      expect(t.pop.innerHTML).toContain(TOUR_SAID.head);
      expect(t.pop.innerHTML).toContain(TOUR_SAID.why);
      expect(t.pop.classList.contains('touring')).toBe(true);
      t.click(button('', 'tutorial'));
      t.click(button('library-close'));
      expect(t.played).toEqual([]);
      expect(t.ui.isOpen).toBe(true);
      // `got it`: the note goes and the library is the library
      t.click(button('library-tour-ok'));
      expect(t.ui.isOpen).toBe(true);
      expect(t.pop.innerHTML).not.toContain(TOUR_SAID.head);
      expect(t.pop.innerHTML).not.toContain('coach-press');
      expect(t.pop.classList.contains('touring')).toBe(false);
      t.click(button('', 'tutorial'));
      expect(t.played).toEqual(['tutorial']);
    });

    it("where the library is held back until today's run, says so, and `got it` closes it", () => {
      const t = toured('gated');
      expect(t.pop.innerHTML).toContain(TOUR_SAID.gated);
      t.click(button('library-tour-ok'));
      expect(t.ui.isOpen).toBe(false);
    });

    it('is not there when the library is opened by its button', () => {
      const t = toured('open');
      t.ui.close();
      t.ui.open([game()]);
      expect(t.pop.innerHTML).not.toContain(TOUR_SAID.head);
      expect(t.pop.innerHTML).not.toContain('coach-press');
    });
  });
});
