import { describe, expect, it } from 'vitest';
import { heardLine, micErrorLine, micFacts, micTest } from './mic';

const fakeWin = (nav: object, more: object = {}): Window => {
  const win = { navigator: nav, isSecureContext: true, setTimeout: (f: () => void) => setTimeout(f, 0), WebAssembly, ...more } as unknown as Window & { top: unknown };
  if (!('top' in more)) (win as { top: unknown }).top = win;
  return win;
};

describe('the diagnostics popup\'s microphone row', () => {
  it('says what the page can tell without asking', () => {
    const doc = { featurePolicy: { allowsFeature: (f: string) => f !== 'microphone' } } as unknown as Document;
    const framed = micFacts(fakeWin({ mediaDevices: { getUserMedia: () => undefined } }, { top: {} }), doc);
    expect(framed[0]).toBe('secure context: true, in a frame: yes');
    expect(framed[1]).toBe('getUserMedia: there');
    expect(framed[2]).toBe("the frame's policy allows the microphone: false");
    const bare = micFacts(fakeWin({}), {} as Document);
    expect(bare[0]).toBe('secure context: true, in a frame: no');
    expect(bare[1]).toBe('getUserMedia: missing (no mediaDevices)');
    expect(bare[2]).toBe("the frame's policy allows the microphone: cannot be read here");
    expect(bare[4]).toBe("the browser's own speech recognition: missing");
  });

  it('names a refusal as the browser did, and says what the name means', () => {
    expect(micErrorLine({ name: 'NotAllowedError', message: 'Permission denied' })).toBe('NO MICROPHONE: NotAllowedError: Permission denied (refused: by the player, the browser, the app or the frame the page is in)');
    expect(micErrorLine({ name: 'NotFoundError' })).toBe('NO MICROPHONE: NotFoundError (no microphone found)');
    expect(micErrorLine('odd')).toBe('NO MICROPHONE: Error (not a name this test knows)');
  });

  it('a stream that is granted and silent is not a working microphone', () => {
    expect(heardLine(0.213, 'running')).toBe('MICROPHONE WORKS: peak level 0.213 over 3 s (audio context running)');
    expect(heardLine(0, 'suspended')).toBe('MICROPHONE GRANTED BUT SILENT: peak level 0.000 over 3 s (audio context suspended)');
  });

  it('a test never rejects: a page with nothing to ask with, and a refused asking, are each a last line', async () => {
    const none = await micTest(fakeWin({}));
    expect(none[1]).toContain('permission before asking: cannot be read');
    expect(none[2]).toBe('WebAssembly: a module compiles');
    expect(none.at(-1)).toBe('NO MICROPHONE: this page has no getUserMedia to ask with');
    const said: string[] = [];
    const refused = await micTest(
      fakeWin({
        permissions: { query: () => Promise.resolve({ state: 'denied' }) },
        mediaDevices: { getUserMedia: () => Promise.reject(Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' })) },
      }),
      (line) => said.push(line),
    );
    expect(refused[1]).toBe('permission before asking: denied');
    expect(refused.at(-1)).toContain('NO MICROPHONE: NotAllowedError: Permission denied');
    expect(said).toEqual(['asking for the microphone…']);
  });
});
