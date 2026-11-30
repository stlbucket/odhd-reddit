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

    it('has no stop-at-each-command play of a game (owner 2026-11-30: `analysis` until then, and `tutorial` before that): practice, demo and watch', () => {
      const t = shown();
      expect(t.pop.innerHTML).not.toContain('data-as="tutorial"');
      expect(t.pop.innerHTML).not.toMatch(/>analy[sz]/);
      expect(t.pop.innerHTML).not.toContain('>tutorial</button>');
      expect(t.pop.innerHTML).not.toContain('coach-press');
      t.click(button('', 'demo'));
      expect(t.played).toEqual(['demo']); // played as it always was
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

  it('where the host has no boards (the website) the table is as it was, with `practice` where `play` was and the one line of the library over it: no board cell', async () => {
    const t = await opened(null);
    expect(t.pop.innerHTML).toContain('<table>');
    expect(t.pop.innerHTML).not.toContain('data-board');
    expect(t.pop.innerHTML).toContain(`<p class="rule">${LIBRARY_SAID.rule}</p><table>`);
    expect(LIBRARY_SAID.rule).toBe('Watch, learn, and practice the classic runs');
    expect(t.pop.innerHTML).toContain(`title="${LIBRARY_SAID.practice}">practice</button>`);
    expect(t.pop.innerHTML).not.toContain('>play</button>'); // no game has `play` (owner 2026-11-29)
    expect([...t.pop.innerHTML.matchAll(/data-as="(\w+)" data-id="a"/g)].map((m) => m[1])).toEqual(['play', 'demo', 'replay']); // practice, demo, watch (owner 2026-11-30)
  });

  it("says the rule, each game's card with the run at the top of its board and no row of the player's own (owner 2026-11-30), and `practice` on every game, whether or not today's run on it is spent", async () => {
    const top = { rank: 1, username: 'shep', title: 'Shepherd', score: 9000, ticks: 3000, verified: false, you: false };
    const t = await opened({ loggedOut: false, games: { a: { today: true, score: 1234, rank: 3, of: 41, leader: top, you: { ...top, rank: 3, username: 'me', score: 1234, you: true } }, b: { today: false, score: null, rank: null, of: 0, leader: null, you: null } } });
    expect(t.pop.innerHTML).toContain(`<p class="rule">${LIBRARY_SAID.rule}</p>`);
    expect(t.pop.innerHTML).not.toContain('<table');
    expect(t.pop.innerHTML).not.toContain('on the board'); // not how many are on it (owner 2026-11-30)
    expect(t.pop.innerHTML).toContain('<div class="row"><span class="place">1</span><span class="name" title="shep">shep</span><span class="rank">Shepherd</span><span class="points">9,000</span>');
    expect(t.pop.innerHTML).not.toContain('<div class="row you">');
    expect(t.pop.innerHTML).not.toContain('data-board'); // no `board` button on a card (owner 2026-11-29): the boards are the trophy button's
    expect(t.pop.innerHTML).not.toContain('>board</button>');
    expect(t.pop.innerHTML.match(/data-as="replay"/g)).toHaveLength(2); // one `watch` a game: the run at the top of its board
    expect(t.pop.innerHTML).not.toContain('data-watch');
    expect(t.pop.innerHTML).toContain(`data-as="play" data-id="a" title="${LIBRARY_SAID.practice}">practice</button>`);
    expect(t.pop.innerHTML).toContain(`data-as="play" data-id="b" title="${LIBRARY_SAID.practice}">practice</button>`);
    expect(t.pop.innerHTML).not.toContain('>play</button>');
    expect(t.pop.innerHTML).toContain('<div class="top"><h3>game a</h3></div>'); // a game the list gives no difficulty has nothing beside its name
    expect([...t.pop.innerHTML.matchAll(/data-as="(\w+)" data-id="a"/g)].map((m) => m[1])).toEqual(['play', 'demo', 'replay']);
  });

  it("a card has how hard its game is top right, beside the name (owner 2026-11-30)", async () => {
    const t = await opened({ loggedOut: false, games: {} });
    expect(t.pop.innerHTML).toContain('<div class="top"><h3>game a</h3></div>');
    const ui = t.ui as unknown as { games: ListedRecording[]; draw(): void };
    ui.games = [{ ...ui.games[0]!, difficulty: 'difficult' }];
    ui.draw();
    expect(t.pop.innerHTML).toContain('<div class="top"><h3>game a</h3><span class="hard">difficult</span></div>');
  });

  it('a visitor who is not logged in is told the same rule, and has `practice` too', async () => {
    const t = await opened({ loggedOut: true, games: { a: { today: false, score: null, rank: null, of: 2, leader: null, you: null }, b: { today: false, score: null, rank: null, of: 0, leader: null, you: null } } });
    expect(t.pop.innerHTML).toContain(LIBRARY_SAID.rule);
    expect(t.pop.innerHTML).toContain(`data-as="play" data-id="a" title="${LIBRARY_SAID.practice}">practice</button>`);
  });

  describe('which game each button shows (owner 2026-11-30)', () => {
    const top = { rank: 1, username: 'shep', title: 'Shepherd', score: 9000, ticks: 3000, verified: false, you: false };
    const none = { today: false, score: null, rank: null, of: 0, leader: null, you: null };
    /** A recorded game with no run in it, as each is after a `SIM_VERSION` bump until it is captured again. */
    const blank = (id: string): ListedRecording => ({ ...game(id), log: { ...game(id).log, ticks: 0 } });
    function shown(standings: LibraryStandings | null, games: ListedRecording[], answer: string | null = null) {
      const played: string[] = [];
      const watched: string[] = [];
      const host = {
        isPaused: () => true,
        togglePause: () => {},
        rank: () => 'Drover',
        playAs: (g: ListedRecording, as: string) => played.push(`${g.id}:${as}`),
        standings: () => Promise.resolve(standings),
        watchTop: (g: ListedRecording, rank: number, name: string, go: () => boolean) => {
          watched.push(`${g.id}:${rank}:${name}`);
          if (answer === null) go();
          return Promise.resolve(answer);
        },
      } as unknown as LibraryHost;
      const { doc, click } = fakeDoc();
      const pop = doc.createElement('div');
      const ui = new LibraryUI(doc, new CourseBests(null), host);
      ui.open(games);
      const press = (id: string, as: string, onTop = false): void => click({ id: '', closest: (sel: string) => (sel.includes('button[data-as]') ? { dataset: { as, id, ...(onTop ? { top: '' } : {}) }, textContent: '' } : null) });
      return { ui, pop, press, played, watched };
    }
    const btn = (html: string, as: string, id: string): string => html.match(new RegExp(`<button type="button" data-as="${as}" data-id="${id}"[^>]*>`))![0];

    it("`watch` on a game with a board plays the run at the top of it, the card's first row, and not the recorded game", async () => {
      const t = shown({ loggedOut: false, games: { a: { today: false, score: null, rank: null, of: 41, leader: top, you: null } } }, [game('a')]);
      await settle();
      expect(btn(t.pop.innerHTML, 'replay', 'a')).toContain(`data-top title="${LIBRARY_SAID.top}"`);
      t.press('a', 'replay', true);
      await settle();
      expect(t.watched).toEqual(['a:1:shep']);
      expect(t.played).toEqual([]);
      expect(t.ui.isOpen).toBe(false);
    });

    it('a top run that could not be fetched leaves the popup up, and its card says why', async () => {
      const t = shown({ loggedOut: false, games: { a: { today: false, score: null, rank: null, of: 41, leader: top, you: null } } }, [game('a')], 'gone');
      await settle();
      t.press('a', 'replay', true);
      await settle();
      expect(t.ui.isOpen).toBe(true);
      expect(t.pop.innerHTML).toContain('<p class="note">gone</p>');
    });

    it('`demo` plays the recorded game, board or no board', async () => {
      const t = shown({ loggedOut: false, games: { a: { today: false, score: null, rank: null, of: 41, leader: top, you: null } } }, [game('a')]);
      await settle();
      expect(btn(t.pop.innerHTML, 'demo', 'a')).not.toContain('disabled');
      t.press('a', 'demo');
      expect(t.played).toEqual(['a:demo']);
      expect(t.watched).toEqual([]);
    });

    it('a button with no game to show is off and says why: `watch` on an empty board, `demo` of a recorded game with no run in it', async () => {
      const t = shown({ loggedOut: false, games: { a: none, b: { ...none, of: 3, leader: top } } }, [game('a'), blank('b')]);
      await settle();
      const html = t.pop.innerHTML;
      expect(btn(html, 'replay', 'a')).toContain(`title="${LIBRARY_SAID.noTop}" disabled`);
      expect(btn(html, 'demo', 'a')).not.toContain('disabled'); // its recorded game has a run
      expect(btn(html, 'demo', 'b')).toContain(`title="${LIBRARY_SAID.noGame}" disabled`);
      expect(btn(html, 'replay', 'b')).not.toContain('disabled'); // its board has a run, though the recorded game has none
      expect(btn(html, 'play', 'b')).not.toContain('disabled'); // the course is always there to practise on
    });

    it('where there are no boards (the website) `watch` is the recorded game, and off with `demo` when it has no run in it', async () => {
      const t = shown(null, [game('a'), blank('b')]);
      await settle();
      const html = t.pop.innerHTML;
      expect(btn(html, 'replay', 'a')).not.toContain('data-top');
      expect(btn(html, 'replay', 'a')).not.toContain('disabled');
      for (const as of ['demo', 'replay']) expect(btn(html, as, 'b')).toContain(`title="${LIBRARY_SAID.noGame}" disabled`);
      t.press('a', 'replay');
      expect(t.played).toEqual(['a:replay']);
    });
  });
});
