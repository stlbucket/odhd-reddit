import { describe, expect, it } from 'vitest';
import { detectPlatform, isUpright, UPRIGHT_QUERY } from './platform';

describe('detectPlatform', () => {
  it('is the web everywhere but Reddit', () => {
    expect(detectPlatform('', 'localhost')).toBe('web');
    expect(detectPlatform('?mode=pasture&seed=3', 'sheep.example.com')).toBe('web');
    expect(detectPlatform('', 'notdevvit.net')).toBe('web');
  });

  it('is Reddit when the page is asked to be, or is served from a Devvit web view host', () => {
    expect(detectPlatform('?platform=reddit', 'localhost')).toBe('reddit');
    expect(detectPlatform('', 'one-dude-and-his-dog-abc123-webview.devvit.net')).toBe('reddit');
    expect(detectPlatform('', 'devvit.net')).toBe('reddit');
  });

  it('lets ?platform=web switch it off on a Devvit host', () => {
    expect(detectPlatform('?platform=web', 'x.devvit.net')).toBe('web');
    expect(detectPlatform('?platform=nope', 'x.devvit.net')).toBe('reddit');
  });
});

describe('isUpright', () => {
  it('is always upright on Reddit, and elsewhere only on a phone held upright', () => {
    expect(isUpright('reddit', () => false)).toBe(true);
    expect(isUpright('web', () => false)).toBe(false);
    expect(isUpright('web', (q) => q === UPRIGHT_QUERY)).toBe(true);
  });
});
