import { WeldAudio } from './engine';

/**
 * The page's side of `weld audio audition` (#974) in the dev server: the runtime's Vite plugin
 * (`./vite-audition`) sends `weld:audio-audition` when Weld swaps a version in (or puts the
 * game's own audio back); the page loads that data into its running `WeldAudio` (same audio
 * context, so it plays at once once the page has been tapped), plays the entry and answers.
 *
 * The template's `src/game/sound.ts` calls it in dev builds only:
 *
 *   if (import.meta.hot) listenForAuditions(import.meta.hot, sound);
 */
export const AUDITION_EVENT = 'weld:audio-audition';
/** Where the page answers (the plugin keeps the newest answer for `weld audio audition`). */
export const AUDITION_ACK_URL = '/__weld/audio/ack';

export interface AuditionMessage {
  action: 'audition' | 'restore';
  /** The runtime data to load (`audio/weld-audio.json`, served from the overlay while auditioning). */
  data: string;
  key?: string;
  entry?: number | null;
  seq: number;
}

export interface AuditionAck {
  seq: number;
  ok: boolean;
  note?: string;
  silent?: string | null;
}

/** The part of Vite's `import.meta.hot` this needs. */
export interface HotChannel {
  on(event: string, cb: (payload: AuditionMessage) => void): void;
}

/** Handle one message: swap the data in, play, answer. Exported for tests. */
export async function handleAudition(
  m: AuditionMessage,
  audio: WeldAudio | null,
  post: (ack: AuditionAck) => Promise<void> | void,
  fetcher?: typeof fetch,
): Promise<AuditionAck> {
  let ack: AuditionAck;
  if (!audio) {
    ack = { seq: m.seq, ok: false, note: 'the game has no audio (no Web Audio here)' };
  } else {
    const sep = m.data.includes('?') ? '&' : '?';
    const data = await WeldAudio.fetchData(`${m.data}${sep}audition=${m.seq}`, fetcher);
    await audio.replaceData(data);
    if (m.action === 'audition' && m.key) {
      const h = audio.audition(m.key, m.entry ?? undefined);
      ack = { seq: m.seq, ok: data != null, silent: h.silent };
      if (audio.context.state !== 'running') ack.note = 'audio is locked until a tap or key in the page';
      console.info('[weld-audio]', `audition: ${m.key}${m.entry != null ? ` entry ${m.entry}` : ''}`);
    } else {
      ack = { seq: m.seq, ok: data != null };
      console.info('[weld-audio]', "audition over: the game's own audio is back");
    }
    if (data == null) ack.note = `can't read ${m.data}`;
  }
  try {
    await post(ack);
  } catch {
    // The dev server went away; nothing to tell.
  }
  return ack;
}

/** Listen for auditions from the dev server; `get` returns the game's running `WeldAudio`. */
export function listenForAuditions(hot: HotChannel, get: () => WeldAudio | null): void {
  hot.on(AUDITION_EVENT, (m) => {
    void handleAudition(m, get(), async (ack) => {
      await fetch(AUDITION_ACK_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-weld-audition': '1' },
        body: JSON.stringify(ack),
      });
    });
  });
}
