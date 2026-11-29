import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { modeParams } from '../game/modes';
import { RECORDING_KIND, type ListedRecording } from '../game/recording';
import { Session } from '../game/session';
import type { LibraryBoard, LibraryStandings } from '../game/day-run';
import { CourseBests, LibraryUI, LIBRARY_SAID, type LibraryHost } from './library';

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
    const host = { isPaused: () => paused, togglePause: () => (paused = !paused), begin: (egg: string) => begun.push(`${egg}:${paused ? 'paused' : 'running'}`), standings: () => Promise.resolve(null), board: () => Promise.resolve(null) } as unknown as LibraryHost;
    const { doc, click } = fakeDoc();
    const ui = new LibraryUI(doc, {} as CourseBests, host);
    ui.open([]);
    expect(paused).toBe(true); // the game is held while the popup is up
    return { click, paused: () => paused, begun };
  }

  it('has its button\'s icon and its name at the head, no tab, with cast and credits at the foot opposite the easter eggs, and nothing of a tutorial (owner 2026-11-29)', () => {
    const { doc } = fakeDoc();
    const pop = doc.createElement('div');
    const host = { isPaused: () => true, togglePause: () => {}, params: () => modeParams('pasture', 1), standings: () => Promise.resolve(null), board: () => Promise.resolve(null) } as unknown as LibraryHost;
    new LibraryUI(doc, {} as CourseBests, host).open([]);
    const head = pop.innerHTML.slice(pop.innerHTML.indexOf('class="head"'), pop.innerHTML.indexOf('library-close'));
    const foot = pop.innerHTML.slice(pop.innerHTML.indexOf('class="foot"'));
    expect(head).toMatch(/<h2 class="pop-title"><svg [^>]*>.+<\/svg>Library<\/h2>/);
    expect(head).not.toContain('data-tab'); // plain words: nothing in the head that looks like a button but close
    expect(foot.indexOf('data-tab="cast"')).toBeGreaterThan(-1);
    expect(foot.indexOf('data-tab="cast"')).toBeLessThan(foot.indexOf('data-tab="credits"'));
    expect(foot.indexOf('data-tab="credits"')).toBeLessThan(foot.indexOf('data-egg="corgi"')); // cast and credits, then the eggs opposite
    expect(pop.innerHTML.toLowerCase()).not.toContain('tutorial'); // the tutorials button's popup is the one place for them
  });

  it('shows the cast and the credits from the buttons at its foot, and opens on the library each time', () => {
    const { doc, click } = fakeDoc();
    const pop = doc.createElement('div');
    const host = { isPaused: () => true, togglePause: () => {}, params: () => modeParams('pasture', 1), standings: () => Promise.resolve(null), board: () => Promise.resolve(null) } as unknown as LibraryHost;
    const ui = new LibraryUI(doc, {} as CourseBests, host);
    const tabButton = (tab: string): unknown => ({ id: '', closest: (sel: string) => (sel === 'button[data-tab]' ? { dataset: { tab } } : null) });
    ui.open([]);
    expect(pop.innerHTML).toContain('</svg>Library</h2>');
    expect(pop.innerHTML).toContain('<table>');
    click(tabButton('cast'));
    expect(pop.innerHTML).toContain('data-tab="cast" aria-pressed="true"');
    expect(pop.innerHTML).toContain('<h3>Doug</h3>');
    expect(pop.innerHTML).not.toContain('<table>');
    expect(pop.innerHTML).toContain('data-egg="corgi"'); // the foot of the popup is the same on both tabs
    click(tabButton('credits'));
    expect(pop.innerHTML).toContain('data-tab="credits" aria-pressed="true"');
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

  describe('the buttons over and on a game', () => {
    /** One recorded game, so the library has a row. */
    function game(): ListedRecording {
      const run = new Session('pasture', 1, true);
      run.issue('come_by');
      run.runTicks(30);
      run.finishRun();
      return { kind: RECORDING_KIND, log: run.lastRun!.log, fingerprint: run.lastRun!.fingerprint, note: '', id: 'g', title: 'g' };
    }
    function shown() {
      const played: string[] = [];
      const host = { isPaused: () => true, togglePause: () => {}, rank: () => 'Drover', playAs: (_: unknown, as: string) => played.push(as), standings: () => Promise.resolve(null), board: () => Promise.resolve(null) } as unknown as LibraryHost;
      const { doc, click } = fakeDoc();
      const pop = doc.createElement('div');
      const ui = new LibraryUI(doc, new CourseBests(null), host);
      ui.open([game()]);
      return { ui, pop, click, played };
    }
    const button = (id: string, as?: string): unknown => ({ id, closest: (sel: string) => (as && sel.includes('button[data-as]') ? { dataset: { as, id: 'g' } } : null) });

    it('calls a game\'s stop-at-each-command play `analysis`, not `tutorial` (owner 2026-11-29): the tutorials have a popup of their own, and no tour is given here', () => {
      const t = shown();
      expect(t.pop.innerHTML).toContain('data-as="tutorial" data-id="g" title="the recorded game, stopping at each command for you to press it">analysis</button>');
      expect(t.pop.innerHTML).not.toContain('>tutorial</button>');
      expect(t.pop.innerHTML).not.toContain('coach-press');
      t.click(button('', 'tutorial'));
      expect(t.played).toEqual(['tutorial']); // played as it always was
      expect(t.ui.isOpen).toBe(false);
    });
  });
});

describe("the library popup's boards (plan M21)", () => {
  beforeEach(() => vi.stubGlobal('window', { addEventListener: () => {}, removeEventListener: () => {} }));
  afterEach(() => vi.unstubAllGlobals());

  function game(id: string): ListedRecording {
    const run = new Session('pasture', 1, true);
    run.issue('come_by');
    run.runTicks(30);
    run.finishRun();
    return { kind: RECORDING_KIND, log: run.lastRun!.log, fingerprint: run.lastRun!.fingerprint, note: '', id, title: `game ${id}` };
  }
  const settle = () => new Promise((done) => setTimeout(done, 0));
  async function opened(standings: LibraryStandings | null, board: LibraryBoard | null = null) {
    const played: string[] = [];
    const asked: string[] = [];
    const host = { isPaused: () => true, togglePause: () => {}, rank: () => 'Drover', playAs: (_: unknown, as: string) => played.push(as), standings: () => Promise.resolve(standings), board: (id: string) => (asked.push(id), Promise.resolve(board)) } as unknown as LibraryHost;
    const { doc, click } = fakeDoc();
    const pop = doc.createElement('div');
    const ui = new LibraryUI(doc, new CourseBests(null), host);
    ui.open([game('a'), game('b')]);
    await settle();
    return { ui, pop, click, played, asked };
  }
  const press = (sel: string, dataset: Record<string, string> = {}): unknown => ({ id: '', closest: (s: string) => (s.includes(sel) ? { dataset } : null) });

  it('where the host has no boards (the website) the table is as it was, with `practice` where `play` was: no board cell, no rule', async () => {
    const t = await opened(null);
    expect(t.pop.innerHTML).toContain('<table>');
    expect(t.pop.innerHTML).not.toContain('data-board');
    expect(t.pop.innerHTML).not.toContain(LIBRARY_SAID.rule);
    expect(t.pop.innerHTML).toContain(`title="${LIBRARY_SAID.practice}">practice</button>`);
    expect(t.pop.innerHTML).not.toContain('>play</button>'); // no game has `play` (owner 2026-11-29)
    expect([...t.pop.innerHTML.matchAll(/data-as="(\w+)" data-id="a"/g)].map((m) => m[1])).toEqual(['tutorial', 'demo', 'replay', 'play']); // analysis, demo, watch, practice
  });

  it("says the rule, each game's card with its leader and the player's row, and `practice` on every game, whether or not today's run on it is spent", async () => {
    const top = { rank: 1, username: 'shep', title: 'Shepherd', score: 9000, ticks: 3000, verified: false, you: false };
    const t = await opened({ loggedOut: false, games: { a: { today: true, score: 1234, rank: 3, of: 41, leader: top, you: { ...top, rank: 3, username: 'me', score: 1234, you: true } }, b: { today: false, score: null, rank: null, of: 0, leader: null, you: null } } });
    expect(t.pop.innerHTML).toContain(`<p class="rule">${LIBRARY_SAID.rule}</p>`);
    expect(t.pop.innerHTML).not.toContain('<table');
    expect(t.pop.innerHTML).toContain('<h3>game a<small>41 on the board</small></h3>');
    expect(t.pop.innerHTML).toContain('<div class="row"><span class="place">1</span><span class="name" title="shep">shep</span><span class="rank">Shepherd</span><span class="points">9,000</span>');
    expect(t.pop.innerHTML).toContain('<div class="row you"><span class="place">3</span><span class="name" title="me">me</span><span class="rank">Shepherd</span><span class="points">1,234</span>');
    expect(t.pop.innerHTML).toContain('<h3>game b<small>no runs yet</small></h3>');
    expect(t.pop.innerHTML).toContain('<button type="button" data-board="a"');
    expect(t.pop.innerHTML.match(/data-as="replay"/g)).toHaveLength(2); // one `watch` a game: the recorded game's
    expect(t.pop.innerHTML).not.toContain('data-watch');
    expect(t.pop.innerHTML).toContain(`data-as="play" data-id="a" title="${LIBRARY_SAID.practice}">practice</button>`);
    expect(t.pop.innerHTML).toContain(`data-as="play" data-id="b" title="${LIBRARY_SAID.practice}">practice</button>`);
    expect(t.pop.innerHTML).not.toContain('>play</button>');
    expect(t.pop.innerHTML).toContain('<div class="top"><h3>game a<small>41 on the board</small></h3></div>'); // nothing beside the name
    expect([...t.pop.innerHTML.matchAll(/data-as="(\w+)" data-id="a"/g)].map((m) => m[1])).toEqual(['tutorial', 'demo', 'replay', 'play']);
  });

  it('a visitor who is not logged in is told the same rule, and has `practice` too', async () => {
    const t = await opened({ loggedOut: true, games: { a: { today: false, score: null, rank: null, of: 2, leader: null, you: null }, b: { today: false, score: null, rank: null, of: 0, leader: null, you: null } } });
    expect(t.pop.innerHTML).toContain(LIBRARY_SAID.rule);
    expect(t.pop.innerHTML).toContain(`data-as="play" data-id="a" title="${LIBRARY_SAID.practice}">practice</button>`);
    expect(t.pop.innerHTML).toContain('<small>2 on the board</small>');
    expect(t.pop.innerHTML).not.toContain(LIBRARY_SAID.notOn);
  });

  it("`board` shows that game's board in the table's place, and `back` returns to the table", async () => {
    const row = { rank: 1, username: 'shep', title: 'Shepherd', score: 900, ticks: 3000, verified: true, you: false };
    const t = await opened({ loggedOut: false, games: { a: { today: false, score: 100, rank: 2, of: 2, leader: null, you: null }, b: { today: false, score: null, rank: null, of: 0, leader: null, you: null } } }, { game: 'a', of: 2, top: [row, { ...row, rank: 2, username: 'me', score: 100, you: true }], you: { ...row, rank: 2, username: 'me', score: 100, you: true } });
    t.click(press('button[data-board]', { board: 'a' }));
    expect(t.pop.innerHTML).toContain(LIBRARY_SAID.asking);
    expect(t.pop.innerHTML).not.toContain('<table');
    await settle();
    expect(t.asked).toEqual(['a']);
    expect(t.pop.innerHTML).toContain('<h2>game a</h2>');
    expect(t.pop.innerHTML).toContain('all time · you are 2 of 2');
    expect(t.pop.innerHTML).toContain('Places 3 to 10 are still open.');
    t.click(press('button[data-back]'));
    expect(t.pop.innerHTML).toContain('<div class="games">');
    expect(t.ui.isOpen).toBe(true);
  });

  it('a board that could not be read says so', async () => {
    const t = await opened({ loggedOut: false, games: { a: { today: false, score: null, rank: null, of: 0, leader: null, you: null } } }, null);
    t.click(press('button[data-board]', { board: 'a' }));
    await settle();
    expect(t.pop.innerHTML).toContain(LIBRARY_SAID.none);
  });
});
