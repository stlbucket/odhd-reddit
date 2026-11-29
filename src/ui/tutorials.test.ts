import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ListedRecording } from '../game/recording';
import { TOUR_SAID, TUTORIALS_SAID, TutorialsUI } from './tutorials';

type Click = (ev: { target: unknown }) => void;

/** The tutorials button's popup (owner 2026-11-29), on as much of a document as it touches. */
describe('the tutorials popup', () => {
  beforeEach(() => vi.stubGlobal('window', { addEventListener: () => {}, removeEventListener: () => {} }));
  afterEach(() => vi.unstubAllGlobals());

  const lesson = (id: string, title: string): ListedRecording => ({ id, title, difficulty: 'tutorial', log: { ticks: 720 } }) as unknown as ListedRecording;
  const games = [lesson('a', 'Tutorial - Away & Easy'), lesson('b', 'Tutorial - <Two>')];

  function page(pausedBefore = false) {
    let onClick: Click = () => {};
    const pop = { id: '', hidden: false, innerHTML: '', addEventListener: (_: string, f: Click) => (onClick = f), querySelector: () => null };
    const doc = { createElement: () => pop, body: { appendChild: () => {} } } as unknown as Document;
    let paused = pausedBefore;
    const started: string[] = [];
    const ui = new TutorialsUI(doc, { isPaused: () => paused, togglePause: () => (paused = !paused), start: (g) => started.push(`${g.id}:${paused ? 'held' : 'running'}`) });
    const press = (id: string, lessonId?: string): void => onClick({ target: { id, closest: () => (lessonId === undefined ? null : { dataset: { lesson: lessonId } }) } });
    return { ui, pop, press, started, paused: () => paused };
  }

  it('lists every tutorial, each with its length and one button, `start tutorial`, and holds the game', () => {
    const t = page();
    t.ui.open(games);
    expect(t.paused()).toBe(true);
    expect(t.pop.innerHTML).toContain('<h3>Tutorial - Away &amp; Easy<small>0:12</small></h3>');
    expect(t.pop.innerHTML).toContain('Tutorial - &lt;Two&gt;');
    expect(t.pop.innerHTML.match(/>start tutorial<\/button>/g)).toHaveLength(2);
    expect(t.pop.innerHTML).toContain(TUTORIALS_SAID.why);
    expect(t.pop.innerHTML).not.toContain(TOUR_SAID.head);
  });

  it('`start tutorial` closes the popup and starts that one, the pause left to the tutorial; `close` lets the game go on', () => {
    const t = page();
    t.ui.open(games);
    t.press('', 'b');
    expect([t.ui.isOpen, t.started]).toEqual([false, ['b:held']]);
    t.ui.open(games);
    t.press('tutorials-close');
    expect([t.ui.isOpen, t.paused()]).toEqual([false, true]); // (the tutorial that began took the pause over: this popup's own was lifted by nobody)
    const u = page();
    u.ui.open(games);
    u.press('tutorials-close');
    expect([u.ui.isOpen, u.paused(), u.started]).toEqual([false, false, []]);
  });

  it('says so where the page has none', () => {
    const t = page();
    t.ui.open([]);
    expect(t.pop.innerHTML).toContain(TUTORIALS_SAID.none);
  });

  it("after the first visit's tutorial it says the tutorials are always here; held back until today's run, it says that and starts none", () => {
    const t = page();
    t.ui.open(games, 'open');
    expect(t.pop.innerHTML).toContain(TOUR_SAID.head);
    expect(t.pop.innerHTML).toContain(TOUR_SAID.why);
    expect(t.pop.innerHTML).not.toContain('disabled');
    const g = page();
    g.ui.open(games, 'gated');
    expect(g.pop.innerHTML).toContain(TOUR_SAID.gated);
    expect(g.pop.innerHTML.match(/ disabled>/g)).toHaveLength(2);
  });
});
