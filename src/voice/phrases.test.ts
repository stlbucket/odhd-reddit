import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PADS } from '../ui/controls';
import { PHRASES, keywordsFile, nameOf, phraseOf } from './phrases';

const vocabulary = new Set(
  readFileSync(new URL('../../public/voice/tokens.txt', import.meta.url), 'utf8')
    .split('\n')
    .map((line) => line.split(' ')[0]),
);

describe('what can be said', () => {
  it('every piece of every phrase is one the model has', () => {
    for (const p of PHRASES) for (const piece of p.pieces.split(' ')) expect(vocabulary.has(piece), `${p.say}: ${piece}`).toBe(true);
  });

  it("every phrase is a command some pad has (or the nip, or the icon row's that'll do), and no two phrases are the same", () => {
    const cmds = new Set(Object.values(PADS).flatMap((pad) => JSON.stringify(pad).match(/"cmd":"([a-z_]+)"/g) ?? []).map((m) => m.slice(7, -1)));
    cmds.add('heel_nip'); // the button a flock with a ram in it adds to every pad
    cmds.add('that_ll_do'); // the long button of the icon row (src/ui/app.ts `syncRecall`), and the arcold pad's
    for (const p of PHRASES) expect(cmds.has(p.cmd), `${p.say}: ${p.cmd}`).toBe(true);
    expect(new Set(PHRASES.map((p) => p.say)).size).toBe(PHRASES.length);
    expect(new Set(PHRASES.map((p) => p.pieces)).size).toBe(PHRASES.length);
  });

  it('the keywords file names each phrase in one word, and an answer finds its phrase again', () => {
    const lines = keywordsFile().split('\n');
    expect(lines[0]).toBe('▁COME ▁BY @come_by');
    expect(lines).toHaveLength(PHRASES.length);
    expect(lines.find((l) => l.endsWith('@away'))).toBe('▁AWAY :4 #0.05 @away');
    for (const line of lines) expect(line.split('@')[1]).not.toContain(' ');
    expect(phraseOf(nameOf("that'll do"))?.cmd).toBe('that_ll_do');
    expect(phraseOf('sit')).toBeNull();
  });
});
