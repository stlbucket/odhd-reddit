import { describe, expect, it } from 'vitest';
import { PADS, type PadId } from './controls';
import { AGAIN_MS, NIP, NO_PHRASE, Once, VoiceUI, markOf, voiceCommand, type VoiceState } from './voice';
import { PHRASES, nameOf } from '../voice/phrases';
import type { Ears, MicStream } from '../voice/listener';
import type { Answer } from '../voice/recogniser';

const PAD_IDS = Object.keys(PADS) as PadId[];
const said = [...new Set(PHRASES.map((p) => p.cmd))];

describe('what a heard phrase means', () => {
  it('every command of every pad can be said, or is listed as having no phrase and why', () => {
    for (const pad of PAD_IDS)
      for (const c of PADS[pad].controls) {
        const reach = said.some((s) => voiceCommand(s, pad, false) === c.cmd);
        expect(reach || !!NO_PHRASE[c.cmd], `${pad}: ${c.cmd}`).toBe(true);
      }
  });

  it('gives nothing a pad has no button for', () => {
    for (const pad of PAD_IDS)
      for (const s of said) {
        const cmd = voiceCommand(s, pad, false);
        if (cmd === null || cmd === 'that_ll_do') continue;
        expect(PADS[pad].controls.some((c) => c.cmd === cmd), `${pad}: ${s} gave ${cmd}`).toBe(true);
      }
  });

  it("the arcade pad's steady is its easy button; that'll do is heard on every pad", () => {
    expect(voiceCommand('steady', 'arcade', false)).toBe('easy');
    expect(voiceCommand('steady', 'shepherd', false)).toBe('steady');
    for (const pad of PAD_IDS) expect(voiceCommand('that_ll_do', pad, false)).toBe('that_ll_do');
  });

  it('in a stand-off nothing but the nip is heard, and the nip nowhere else', () => {
    for (const pad of PAD_IDS) {
      for (const s of said) expect(voiceCommand(s, pad, true)).toBe(s === NIP ? NIP : null);
      expect(voiceCommand(NIP, pad, false)).toBeNull();
    }
  });

  it('no two phrases are the same words', () => {
    expect(new Set(PHRASES.map((p) => p.say)).size).toBe(PHRASES.length);
  });
});

describe('the mark over the field', () => {
  it('a spinner while it gets ready, the microphone once it listens, the reason when it fails, nothing when off', () => {
    expect(markOf({ on: true, busy: true, said: 'fetching…' })).toEqual({ kind: 'busy', said: 'voice commands: getting ready…' });
    expect(markOf({ on: true, busy: false, said: 'listening: say come by' })).toEqual({ kind: 'on', said: 'listening' });
    expect(markOf({ on: false, busy: false, said: 'no microphone was found' })).toEqual({ kind: 'off', said: 'voice commands off: no microphone was found' });
    expect(markOf({ on: false, busy: false, said: '' }).kind).toBe('none');
  });
});

describe('the guard against a command given twice', () => {
  it('the same command again at once is one; later, or another, is given', () => {
    const once = new Once();
    expect(once.take('away', 1000)).toBe(true);
    expect(once.take('away', 1000 + AGAIN_MS - 1)).toBe(false);
    expect(once.take('come_by', 1000 + AGAIN_MS)).toBe(true);
    expect(once.take('come_by', 1000 + 3 * AGAIN_MS)).toBe(true);
  });
});

describe('the switch', () => {
  function rig(microphone: Ears['microphone']) {
    let answer: ((a: Answer) => void) | null = null;
    const stopped: string[] = [];
    const stream: MicStream = { getTracks: () => [{ stop: () => void stopped.push('track'), addEventListener: () => undefined }] };
    const ears: Ears = {
      recogniser: () => Promise.resolve({ readyMs: 1, fetched: [], open: (a) => ((answer = a), { feed: () => undefined, stats: () => null, close: () => undefined }) }),
      microphone: () => microphone().then((s) => (s ? stream : s)),
      tap: () => ({ rate: 48000, stop: () => undefined }),
    };
    const heard: string[] = [];
    const states: VoiceState[] = [];
    let now = 0;
    const win = { performance: { now: () => now } } as unknown as Window;
    const ui = new VoiceUI({} as Document, win, { heard: (c) => heard.push(c), state: (s) => states.push(s) }, ears);
    return { ui, heard, states, stopped, say: (phrase: string, at: number) => ((now = at), answer?.({ name: nameOf(phrase), tries: 1, workMs: 1 })) };
  }

  it('on: listens, gives each command once; off: stops the microphone', async () => {
    const r = rig(() => Promise.resolve({} as MicStream));
    expect(await r.ui.setOn(true)).toBe(true);
    r.say('come by', 1000);
    r.say('come bye', 1200); // the same command by its other phrase, at once: one command
    r.say('away to me', 1300);
    expect(r.heard).toEqual(['come_by', 'away']);
    expect(r.states.at(-1)).toMatchObject({ on: true, busy: false });
    expect(await r.ui.setOn(false)).toBe(false);
    expect(r.stopped).toEqual(['track']);
    expect(r.states.at(-1)).toEqual({ on: false, busy: false, said: '' });
  });

  it('a refusal leaves it off and says how to allow it', async () => {
    const r = rig(() => Promise.reject(Object.assign(new Error('no'), { name: 'NotAllowedError' })));
    expect(await r.ui.setOn(true)).toBe(false);
    expect(r.ui.on).toBe(false);
    expect(r.states.at(-1)).toMatchObject({ on: false, busy: false });
    expect(r.states.at(-1)!.said).toContain('allow it');
  });
});
