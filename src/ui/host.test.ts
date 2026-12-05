import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MODES } from '../game/modes';
import { Session } from '../game/session';
import { DEFAULT_HOST, DEV_HOST, hostMode, isUpright, layer, padsOffered, resolveHost, UPRIGHT_QUERY } from './host';

describe('the host with no config (the website)', () => {
  it('offers every game, is upright only on a phone held upright, and leaves the pad, full screen and install to the player', () => {
    expect(resolveHost()).toEqual({ modes: ['pasture', 'competition', 'assault', 'standoff'], upright: 'auto', pad: null, fullscreen: true, install: true, voice: true, startMenu: true, dayFirst: false, mayDiagnose: DEFAULT_HOST.mayDiagnose, version: DEFAULT_HOST.version, daily: DEFAULT_HOST.daily, dayRun: DEFAULT_HOST.dayRun, runStart: DEFAULT_HOST.runStart, runCheckpoint: DEFAULT_HOST.runCheckpoint, runEnd: DEFAULT_HOST.runEnd, verifyRun: null, board: DEFAULT_HOST.board, streak: DEFAULT_HOST.streak, saved: DEFAULT_HOST.saved, save: DEFAULT_HOST.save, logIn: DEFAULT_HOST.logIn, mayJoin: DEFAULT_HOST.mayJoin, join: DEFAULT_HOST.join, libraryStandings: DEFAULT_HOST.libraryStandings, libraryBoard: DEFAULT_HOST.libraryBoard, libraryStart: DEFAULT_HOST.libraryStart, libraryCheckpoint: DEFAULT_HOST.libraryCheckpoint, libraryEnd: DEFAULT_HOST.libraryEnd, boardRun: DEFAULT_HOST.boardRun });
    expect(resolveHost(DEV_HOST).modes).toEqual(MODES); // ?dev-mode=1 on a page with no config: every game
    expect(resolveHost(undefined)).toEqual(DEFAULT_HOST);
    expect(resolveHost(null)).toEqual(DEFAULT_HOST);
    expect(resolveHost({})).toEqual(DEFAULT_HOST);
  });

  it('has no daily: the website asks nobody which day it is', async () => {
    expect(await resolveHost().daily()).toBeNull();
    expect(resolveHost({ daily: '/api/day' }).daily).toBe(DEFAULT_HOST.daily); // not a function: ignored
  });

  it('is a fresh object each time: nothing can change the default', () => {
    const a = resolveHost();
    a.install = false;
    expect(resolveHost().install).toBe(true);
    expect(DEFAULT_HOST.install).toBe(true);
  });
});

describe('a host config', () => {
  it('changes only the entries it names', () => {
    expect(resolveHost({ pad: 'arcold' })).toEqual({ ...DEFAULT_HOST, pad: 'arcold' });
    expect(resolveHost({ modes: ['competition'], upright: 'always', fullscreen: false, install: false })).toEqual({ ...DEFAULT_HOST, modes: ['competition'], upright: 'always', fullscreen: false, install: false });
    expect(resolveHost({ pad: 'shepherd' }).pad).toBe('shepherd');
    expect(resolveHost({ pad: null }).pad).toBeNull();
    expect(resolveHost({ pad: ['arcold', 'arcade'] }).pad).toEqual(['arcold', 'arcade']);
    expect(resolveHost({ pad: ['arcold', 'joystick'] }).pad).toBeNull(); // a list with a pad there is not: ignored
    expect(resolveHost({ pad: [] }).pad).toBeNull();
    expect(padsOffered(null)).toEqual(['arcade', 'shepherd']);
    expect(padsOffered('shepherd')).toEqual(['shepherd']);
    expect(padsOffered(['arcold', 'arcade'])).toEqual(['arcold', 'arcade']);
  });

  it('has an entry the game cannot use ignored, with a warning, and the rest still taken', () => {
    const warnings: string[] = [];
    const warn = (m: string) => warnings.push(m);
    const bad = { modes: ['pasture', 'chess'], upright: 'sideways', pad: 'joystick', fullscreen: 'no', install: 0, runEnd: '/api/run', verifyRun: 'yes', colour: 'red' };
    expect(resolveHost(bad, warn)).toEqual(DEFAULT_HOST);
    expect(warnings).toHaveLength(8);
    expect(warnings.join('\n')).toContain('"colour"');
    expect(resolveHost({ modes: [], install: false }, warn)).toEqual({ ...DEFAULT_HOST, install: false }); // no games at all is not a config
    expect(resolveHost('reddit', warn)).toEqual(DEFAULT_HOST);
    expect(resolveHost(7, warn)).toEqual(DEFAULT_HOST);
  });

  it('warns on the [host] console channel unless told otherwise', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    resolveHost({ nope: 1 });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(String(spy.mock.calls[0]?.[0])).toMatch(/^\[host\] /);
    spy.mockRestore();
  });
});

/** How the layering carries a host's functions, shown on a made-up one. */
describe('functions in a host config', () => {
  interface FakeHost {
    install: boolean;
    submitRun(score: number): Promise<{ rank: number | null }>;
  }
  const base: FakeHost = { install: true, submitRun: () => Promise.resolve({ rank: null }) };

  it('the default does nothing, and a config replaces it with its own, which the game then calls', async () => {
    expect(await layer(base, undefined).submitRun(10)).toEqual({ rank: null });
    const sent: number[] = [];
    const host = layer(base, {
      submitRun: (score: number) => {
        sent.push(score);
        return Promise.resolve({ rank: 3 });
      },
    });
    expect(await host.submitRun(120)).toEqual({ rank: 3 });
    expect(sent).toEqual([120]);
    expect(host.install).toBe(true);
  });

  it('something that is not a function does not take a function\'s place', async () => {
    const warnings: string[] = [];
    const host = layer(base, { submitRun: '/api/run' }, {}, (m) => warnings.push(m));
    expect(await host.submitRun(1)).toEqual({ rank: null });
    expect(warnings).toHaveLength(1);
  });
});

describe("the day's scored run with no config (the website)", () => {
  it('has no server: no attempt is known, a run is never scored, nothing is stored or sent, and there is nobody to verify', async () => {
    const host = resolveHost();
    expect(await host.dayRun()).toBeNull();
    expect(await host.runStart(4)).toBe(false);
    const log = new Session('pasture', 7, true).runLog();
    expect(host.runCheckpoint(4, log)).toBeUndefined();
    expect(await host.runEnd(4, log)).toBeNull();
    expect(host.verifyRun).toBeNull();
    expect(await host.board(4)).toBeNull(); // the website has no board
    expect(await host.streak()).toBeNull(); // and keeps no streak
    expect(await host.mayJoin()).toBe(false); // and has no community to join (plan M13)
    expect(await host.join()).toBe(false);
  });

  it('a host may say there is nobody to verify, or give the function; nothing else takes its place', () => {
    const verifyRun = () => Promise.resolve({ ok: false as const, reason: 'no-run', message: 'none' });
    expect(resolveHost({ verifyRun }, () => {}).verifyRun).toBe(verifyRun);
    expect(resolveHost({ verifyRun: null }, () => {}).verifyRun).toBeNull();
  });
});

describe('isUpright', () => {
  it('is always upright where the host holds the page so, and elsewhere only on a phone held upright', () => {
    expect(isUpright({ upright: 'always' }, () => false)).toBe(true);
    expect(isUpright({ upright: 'auto' }, () => false)).toBe(false);
    expect(isUpright({ upright: 'auto' }, (q) => q === UPRIGHT_QUERY)).toBe(true);
  });
});

describe('hostMode', () => {
  it('opens the game ?mode= asks for when the host offers it, and the menu over the pasture when not', () => {
    expect(hostMode(resolveHost(DEV_HOST), 'jerky')).toEqual({ urlMode: 'jerky', mode: 'jerky' });
    expect(hostMode(DEFAULT_HOST, 'jerky')).toEqual({ urlMode: null, mode: 'pasture' }); // the website offers the two main games
    expect(hostMode(DEFAULT_HOST, 'competition')).toEqual({ urlMode: 'competition', mode: 'competition' });
    expect(hostMode(DEFAULT_HOST, null)).toEqual({ urlMode: null, mode: 'pasture' });
    expect(hostMode({ modes: ['pasture', 'competition'] }, 'jerky')).toEqual({ urlMode: null, mode: 'pasture' });
    expect(hostMode({ modes: ['competition'] }, null)).toEqual({ urlMode: null, mode: 'competition' });
  });
});

/**
 * The rule (AGENTS.md, docs/decisions.md 2026-11-24): the website's build runs with no config and no server; a call
 * to a server goes only through the host; src/ imports no Devvit package and does not ask whether it is on Reddit.
 */
describe('the website needs no server', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('a Competition run played to its end with no config asks the network for nothing', () => {
    const fetched = vi.fn(() => Promise.reject(new Error('the game called a server')));
    vi.stubGlobal('fetch', fetched);
    const host = resolveHost();
    const { mode } = hostMode(host, 'competition');
    const s = new Session(mode, 7, isUpright(host, () => false));
    s.setDemo(true);
    while (s.tick < 8000 && !s.state().finished) s.runTicks(1);
    expect(s.state().finished).toBe(true);
    s.runLog();
    expect(fetched).not.toHaveBeenCalled();
  }, 60_000);

  const SRC = fileURLToPath(new URL('..', import.meta.url));
  const sources = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? sources(join(dir, e.name)) : /\.(ts|css)$/.test(e.name) && !e.name.endsWith('.test.ts') ? [join(dir, e.name)] : []));
  const offenders = (pattern: RegExp) => sources(SRC).filter((f) => pattern.test(readFileSync(f, 'utf8'))).map((f) => f.slice(SRC.length));

  it('nothing in src/ imports a Devvit package or calls /api/', () => {
    expect(offenders(/@devvit\/|['"`]\/api\//)).toEqual([]);
  });

  it('nothing in src/ asks whether it is on Reddit: it reads the host', () => {
    expect(offenders(/[=!]==? *['"]reddit['"]|contains\(['"]reddit['"]\)|html\.reddit|detectPlatform|REDDIT_MODES|devvit\.net/)).toEqual([]);
  });
});
