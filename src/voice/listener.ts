/**
 * The listener (docs/plan-voice.md, V1): the microphone into the recogniser, phrases out. It owns the stream: it asks
 * for it (echo cancellation and noise suppression on, so the game's own sound through the speaker is not taken for
 * the player), stops every track when it stops, and says why when it cannot start or when the stream ends by itself.
 * It knows nothing of the game: what a phrase means is src/ui/voice.ts's.
 *
 * What it needs of the browser is `Ears`, so that a test can stand in for all of it (`listener.test.ts`).
 * Nothing heard is kept, sent or logged: only a phrase's name leaves here.
 */
import type { Answer, Recogniser } from './recogniser';

/** A microphone's stream, as much of it as is used. */
export interface MicStream {
  getTracks(): { stop(): void; addEventListener(type: 'ended', fn: () => void): void }[];
}

export interface Ears {
  /** The recogniser, fetched if it is not here yet. Rejects with why. */
  recogniser(): Promise<Recogniser>;
  /** The microphone. Rejects as `getUserMedia` does; null: nobody answered the asking. */
  microphone(): Promise<MicStream | null>;
  /** Hand every stretch of the stream's sound to `each`. Answers the sound's rate and how to stop. */
  tap(stream: MicStream, each: (samples: Float32Array) => void): { rate: number; stop(): void };
  /** The microphone is let go of, or was never had: the device's sound goes back to how it plays a game (`soundAs`). */
  released?(): void;
}

/** Why it could not start, or stopped by itself: a word for the code and a line for the player. */
export interface Why {
  kind: 'refused' | 'no-microphone' | 'no-answer' | 'no-recogniser' | 'ended';
  said: string;
}

export type Started = { ok: true; stop(): void } | { ok: false; why: Why };

/** A failed asking for the microphone, by the error's name as the browser gave it. */
export function whyNot(e: unknown): Why {
  const name = (e as { name?: unknown } | null)?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return { kind: 'refused', said: "the microphone was refused: allow it in the browser's settings for this page, then switch this on again" };
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return { kind: 'no-microphone', said: 'no microphone was found' };
  return { kind: 'no-microphone', said: `the microphone could not be opened${typeof name === 'string' && name ? ` (${name})` : ''}` };
}

/**
 * Start listening. `heard`: a phrase's name (phrases.ts `nameOf`), each time one is heard. `ended`: the stream stopped
 * by itself (the microphone was unplugged, the permission taken away); everything is already stopped then. It never
 * rejects, and `stop` may be called more than once.
 */
export async function startListening(ears: Ears, heard: (name: string) => void, ended: (why: Why) => void): Promise<Started> {
  let recogniser: Recogniser;
  try {
    recogniser = await ears.recogniser();
  } catch (e) {
    return { ok: false, why: { kind: 'no-recogniser', said: `the recogniser could not be loaded (${e instanceof Error ? e.message : String(e)})` } };
  }
  let stream: MicStream | null;
  try {
    stream = await ears.microphone();
  } catch (e) {
    ears.released?.();
    return { ok: false, why: whyNot(e) };
  }
  if (!stream) ears.released?.();
  if (!stream) return { ok: false, why: { kind: 'no-answer', said: 'the microphone was not allowed in time' } };
  const mic = stream;
  let on = true;
  const listener = recogniser.open((a: Answer) => {
    if (on && a.name) heard(a.name);
  });
  const tap = ears.tap(mic, (samples) => {
    if (on) listener.feed(samples, tap.rate);
  });
  const stop = (): void => {
    if (!on) return;
    on = false;
    tap.stop();
    listener.close();
    for (const t of mic.getTracks()) t.stop();
    ears.released?.();
  };
  for (const t of mic.getTracks())
    t.addEventListener('ended', () => {
      if (!on) return;
      stop();
      ended({ kind: 'ended', said: 'the microphone stopped' });
    });
  return { ok: true, stop };
}

/** A microphone that shows no prompt leaves the asking unanswered for good (src/ui/mic.ts). */
const ANSWER_MS = 30000;
/** Samples a stretch: about 43 ms at 48 kHz. */
const STRETCH = 2048;

/**
 * An iPhone plays everything at a call's level, quiet, from the moment a page has the microphone, and goes on doing so
 * after the page has let go of it, until the page is closed (WebKit bug 236219). What is reported to lift it: say
 * `play-and-record` before the asking and `playback` once the tracks are stopped. Only WebKit has `audioSession`;
 * elsewhere this does nothing.
 */
export function soundAs(win: Window, type: 'play-and-record' | 'playback'): void {
  const session = (win.navigator as unknown as { audioSession?: { type: string } }).audioSession;
  if (!session) return;
  try {
    session.type = type;
  } catch {
    // a browser that refuses the type plays as it did
  }
}

/** The browser's own ears. The recogniser is a chunk of its own, fetched on the first asking. */
export function browserEars(doc: Document, win: Window): Ears {
  return {
    recogniser: () => import('./recogniser').then((m) => m.loadRecogniser(doc, win)),
    microphone: () => {
      soundAs(win, 'play-and-record');
      return Promise.race([
        win.navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } }),
        new Promise<null>((done) => win.setTimeout(() => done(null), ANSWER_MS)),
      ]);
    },
    released: () => soundAs(win, 'playback'),
    tap(stream, each) {
      const w = win as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
      const ctx = new (w.AudioContext ?? w.webkitAudioContext!)();
      void ctx.resume().catch(() => undefined);
      const node = ctx.createScriptProcessor(STRETCH, 1, 1);
      const mute = ctx.createGain();
      mute.gain.value = 0; // the node only runs while it leads somewhere: to the speaker, at nothing
      node.onaudioprocess = (ev) => each(new Float32Array(ev.inputBuffer.getChannelData(0)));
      ctx.createMediaStreamSource(stream as unknown as MediaStream).connect(node);
      node.connect(mute).connect(ctx.destination);
      return {
        rate: ctx.sampleRate,
        stop() {
          node.onaudioprocess = null;
          node.disconnect();
          void ctx.close().catch(() => undefined);
        },
      };
    },
  };
}
