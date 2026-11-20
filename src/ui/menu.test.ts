import { describe, expect, it } from 'vitest';
import { FORGET_TEXT, MenuState, keyAction } from './menu';

function host(o: { stamped?: boolean; forgets?: boolean | Error } = {}) {
  const paused: boolean[] = [];
  let reports = 0;
  let forgets = 0;
  return {
    paused,
    get reports() {
      return reports;
    },
    get forgets() {
      return forgets;
    },
    setPaused: (p: boolean) => void paused.push(p),
    report: async () => void reports++,
    canForget: async () => o.stamped ?? true,
    forget: async () => {
      forgets++;
      if (o.forgets instanceof Error) throw o.forgets;
      return o.forgets ?? true;
    },
  };
}

describe('pause menu', () => {
  it('maps Esc to the menu and F8 to Report a bug', () => {
    expect(keyAction('Escape')).toBe('toggle');
    expect(keyAction('F8')).toBe('report');
    expect(keyAction('a')).toBeNull();
  });

  it('pauses while the menu is open', () => {
    const h = host();
    const m = new MenuState(h);
    expect(m.key('Escape')).toBe(true);
    expect(m.open).toBe(true);
    m.key('Escape');
    expect(h.paused).toEqual([true, false]);
    expect(m.key('x')).toBe(false);
  });

  it('F8 opens Report a bug, stays paused until the dialog closes, and keys go to the dialog', async () => {
    const h = host();
    const m = new MenuState(h);
    m.setOpen(true);
    await m.report();
    expect(h.reports).toBe(1);
    expect(m.open).toBe(false);
    expect(m.reporting).toBe(true);
    expect(m.key('Escape')).toBe(false); // the dialog's Esc, not the menu's
    expect(m.key('F8')).toBe(false);
    expect(h.reports).toBe(1);
    m.reportClosed();
    expect(h.paused).toEqual([true, true, false]);
    m.key('F8');
    await Promise.resolve();
    expect(h.reports).toBe(2);
  });

  it('a dialog that fails to open hands the game back', async () => {
    const paused: boolean[] = [];
    const m = new MenuState({
      setPaused: (p) => void paused.push(p),
      report: () => Promise.reject(new Error('no')),
      canForget: async () => false,
      forget: async () => false,
    });
    const err = console.error;
    console.error = () => {};
    await m.report();
    console.error = err;
    expect(m.reporting).toBe(false);
    expect(paused).toEqual([true, false]);
  });

  it('Delete my reports is only in stamped builds', async () => {
    const m = new MenuState(host({ stamped: false }));
    await m.checkForget();
    expect(m.canForget).toBe(false);
    m.askForget();
    expect(m.forget).toBe('idle');
  });

  it('Delete my reports asks first, then shows how it went', async () => {
    const h = host();
    const m = new MenuState(h);
    await m.checkForget();
    m.setOpen(true);
    m.askForget();
    expect(m.forget).toBe('confirm');
    m.cancelForget();
    expect(m.forget).toBe('idle');
    expect(h.forgets).toBe(0);
    m.askForget();
    expect(m.key('Escape')).toBe(true); // Esc backs out of the question, the menu stays
    expect(m.open).toBe(true);
    expect(m.forget).toBe('idle');
    m.askForget();
    await m.confirmForget();
    expect(h.forgets).toBe(1);
    expect(m.forget).toBe('done');
    expect(FORGET_TEXT.done).toMatch(/deleted/);
    m.setOpen(false);
    expect(m.forget).toBe('idle');
  });

  it('a failed Delete my reports says so and can be tried again', async () => {
    for (const forgets of [false, new Error('offline')]) {
      const h = host({ forgets });
      const m = new MenuState(h);
      await m.checkForget();
      m.setOpen(true);
      m.askForget();
      const err = console.error;
      console.error = () => {};
      await m.confirmForget();
      console.error = err;
      expect(m.forget).toBe('failed');
      m.setOpen(false);
      m.setOpen(true);
      m.askForget();
      expect(m.forget).toBe('confirm');
    }
  });
});
