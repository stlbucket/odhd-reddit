import { describe, expect, it } from 'vitest';
import { REDDIT_HOST } from '../reddit/app/src/host/reddit-host';
import { DEFAULT_HOST, hostMode, isUpright, resolveHost } from '../src/ui/host';

/** Reddit's config (reddit/app/src/host/), laid over the website's values as the game does at start-up. */
describe("Reddit's host config", () => {
  it('is taken whole: the game finds nothing in it to ignore', () => {
    const warnings: string[] = [];
    resolveHost(REDDIT_HOST, (m) => warnings.push(m));
    expect(warnings).toEqual([]);
  });

  it('gives the two daily games, the page always upright, the arcade pad, no full screen and no install', () => {
    expect(resolveHost(REDDIT_HOST, () => {})).toEqual({ modes: ['pasture', 'competition'], upright: 'always', pad: 'arcade', fullscreen: false, install: false });
  });

  it('opens no other game by ?mode=, and is upright on any screen', () => {
    const host = resolveHost(REDDIT_HOST, () => {});
    expect(hostMode(host, 'jerky')).toEqual({ urlMode: null, mode: 'pasture' });
    expect(hostMode(host, 'competition')).toEqual({ urlMode: 'competition', mode: 'competition' });
    expect(isUpright(host, () => false)).toBe(true);
  });

  it('changes every entry the website has (a new entry is decided for Reddit too)', () => {
    expect(Object.keys(REDDIT_HOST).sort()).toEqual(Object.keys(DEFAULT_HOST).sort());
  });
});
