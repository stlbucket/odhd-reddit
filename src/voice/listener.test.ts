import { describe, expect, it } from 'vitest';
import { soundAs, startListening, whyNot, type Ears, type MicStream, type Why } from './listener';
import type { Answer, Recogniser } from './recogniser';

/** A stand-in for the browser: a recogniser that answers what it is told to, a microphone, and a tap a test feeds by hand. */
function fake(over: Partial<Ears> = {}) {
  const log: string[] = [];
  let answer: ((a: Answer) => void) | null = null;
  let each: ((samples: Float32Array) => void) | null = null;
  const enders: (() => void)[] = [];
  let fed = 0;
  const stream: MicStream = { getTracks: () => [{ stop: () => void log.push('track stopped'), addEventListener: (_t, fn) => void enders.push(fn) }] };
  const recogniser: Recogniser = {
    readyMs: 1, fetched: [],
    open: (a) => {
      answer = a;
      return { feed: () => void fed++, stats: () => null, close: () => void log.push('listener closed') };
    },
  };
  const ears: Ears = {
    recogniser: () => Promise.resolve(recogniser),
    microphone: () => Promise.resolve(stream),
    tap: (_s, fn) => {
      each = fn;
      return { rate: 48000, stop: () => void log.push('tap stopped') };
    },
    ...over,
  };
  return { ears, log, say: (name: string) => answer?.({ name, tries: 1, workMs: 5 }), sound: () => each?.(new Float32Array(8)), unplug: () => enders.forEach((fn) => fn()), fed: () => fed };
}

describe('the listener', () => {
  it('gives each heard phrase, and nothing for an utterance that was no phrase', async () => {
    const f = fake();
    const heard: string[] = [];
    const got = await startListening(f.ears, (n) => heard.push(n), () => undefined);
    expect(got.ok).toBe(true);
    f.sound();
    f.say('come_by');
    f.say('');
    f.say('away');
    expect(heard).toEqual(['come_by', 'away']);
    expect(f.fed()).toBe(1);
  });

  it('stops everything it started, once, and hears nothing after', async () => {
    const f = fake();
    const heard: string[] = [];
    const got = await startListening(f.ears, (n) => heard.push(n), () => undefined);
    if (!got.ok) throw new Error('did not start');
    got.stop();
    got.stop();
    f.sound();
    f.say('away');
    expect(f.log).toEqual(['tap stopped', 'listener closed', 'track stopped']);
    expect(heard).toEqual([]);
    expect(f.fed()).toBe(0);
  });

  it('says why a refusal, a missing microphone and an unanswered asking did not start', async () => {
    const refused = await startListening(fake({ microphone: () => Promise.reject(Object.assign(new Error('no'), { name: 'NotAllowedError' })) }).ears, () => undefined, () => undefined);
    expect(refused).toMatchObject({ ok: false, why: { kind: 'refused' } });
    const none = await startListening(fake({ microphone: () => Promise.reject(Object.assign(new Error('no'), { name: 'NotFoundError' })) }).ears, () => undefined, () => undefined);
    expect(none).toMatchObject({ ok: false, why: { kind: 'no-microphone' } });
    const silent = await startListening(fake({ microphone: () => Promise.resolve(null) }).ears, () => undefined, () => undefined);
    expect(silent).toMatchObject({ ok: false, why: { kind: 'no-answer' } });
    expect(whyNot({ name: 'NotReadableError' }).said).toContain('NotReadableError');
  });

  it('asks for no microphone when the recogniser cannot be loaded', async () => {
    let asked = false;
    const f = fake({ recogniser: () => Promise.reject(new Error('could not load')), microphone: () => ((asked = true), Promise.resolve(null)) });
    const got = await startListening(f.ears, () => undefined, () => undefined);
    expect(got).toMatchObject({ ok: false, why: { kind: 'no-recogniser' } });
    expect(asked).toBe(false);
  });

  it('a stream that ends by itself stops everything and says so once', async () => {
    const f = fake();
    const ends: Why[] = [];
    const got = await startListening(f.ears, () => undefined, (w) => ends.push(w));
    f.unplug();
    f.unplug();
    expect(ends.map((w) => w.kind)).toEqual(['ended']);
    expect(f.log).toEqual(['tap stopped', 'listener closed', 'track stopped']);
    if (got.ok) got.stop(); // nothing more to stop
    expect(f.log).toHaveLength(3);
  });

  it('gives the device its sound back once the microphone is let go of, and when it was never had', async () => {
    const log: string[] = [];
    const f = fake({ released: () => void log.push('released') });
    const got = await startListening(f.ears, () => undefined, () => undefined);
    expect(log).toEqual([]);
    if (got.ok) got.stop();
    if (got.ok) got.stop();
    expect(log).toEqual(['released']);
    expect(f.log.at(-1)).toBe('track stopped'); // after the tracks: a microphone still open keeps the call's level
    const refused = fake({ released: () => void log.push('released'), microphone: () => Promise.reject(Object.assign(new Error('no'), { name: 'NotAllowedError' })) });
    await startListening(refused.ears, () => undefined, () => undefined);
    const silent = fake({ released: () => void log.push('released'), microphone: () => Promise.resolve(null) });
    await startListening(silent.ears, () => undefined, () => undefined);
    expect(log).toEqual(['released', 'released', 'released']);
  });

  it('says how the sound is to play only where the browser has an audio session', () => {
    const session = { type: 'auto' };
    soundAs({ navigator: { audioSession: session } } as unknown as Window, 'play-and-record');
    expect(session.type).toBe('play-and-record');
    soundAs({ navigator: { audioSession: session } } as unknown as Window, 'playback');
    expect(session.type).toBe('playback');
    expect(() => soundAs({ navigator: {} } as unknown as Window, 'playback')).not.toThrow();
  });
});
