/**
 * `recogniser`, a row of the diagnostics popup (docs/plan-voice.md, V0; owner 2026-12-04): can this device hear the
 * shepherd's commands? `test recogniser` fetches the recogniser (src/voice/recogniser.ts, loaded here on first use),
 * listens for a minute and writes each phrase it hears, with how long after the sound stopped it answered, then what
 * the download weighed and what the listening cost the page. The lines go into the report, to be copied from each
 * device. The popup may be closed while it listens: a game played aloud beside it is the test of false commands.
 * Nothing heard is kept, sent or played: only the phrases' names and the times.
 */
import { micErrorLine } from './mic';

/** What the last test found, for the report (src/ui/diag.ts): empty until `test recogniser` is pressed. */
export const voiceLog: string[] = [];

const LISTEN_MS = 60000;
/** A level, 0 to 1, over which a stretch of sound counts as somebody speaking: the lag is counted from the last such stretch. */
const LOUD = 0.05;
/** A microphone that shows no prompt leaves the asking unanswered for good (src/ui/mic.ts). */
const ANSWER_MS = 30000;
/** Samples a stretch: about 43 ms at 48 kHz, so a lag is right to within that. */
const STRETCH = 2048;

const mb = (bytes: number): string => `${(bytes / 1e6).toFixed(1)} MB`;

/** One heard phrase: when, what, and how long after the last loud stretch (none: nothing loud was heard before it). */
export function heardLine(atMs: number, say: string, lagMs: number | null): string {
  return `${(atMs / 1000).toFixed(1).padStart(5)} s  ${say}${lagMs === null ? '' : `  (${Math.round(lagMs)} ms after the sound stopped)`}`;
}

/** What the download weighed: the files under `voice/` this page fetched, as sent and as they are. */
export function downloadLine(entries: readonly { name: string; transferSize?: number; encodedBodySize?: number; decodedBodySize?: number }[]): string {
  const mine = entries.filter((e) => /\/voice\/[^/]+$/.test(e.name.split('?')[0]!));
  if (!mine.length) return 'download: not measured (this browser lists no fetched files)';
  const sum = (of: (e: (typeof mine)[number]) => number | undefined): number => mine.reduce((n, e) => n + (of(e) ?? 0), 0);
  const sent = sum((e) => e.transferSize);
  return `download: ${mine.length} files, ${mb(sum((e) => e.decodedBodySize))} unpacked, ${sent > 0 ? `${mb(sent)} over the network` : `${mb(sum((e) => e.encodedBodySize))} as stored (from this browser's cache, or sizes hidden)`}`;
}

/** What the listening cost: the recogniser's work as a share of the time listened, and its slowest stretch. */
export function costLine(listenedMs: number, workMs: number, worstMs: number, heard: number, rate: number): string {
  const share = listenedMs > 0 ? (100 * workMs) / listenedMs : 0;
  return `listened ${(listenedMs / 1000).toFixed(0)} s at ${rate} Hz: ${heard} phrase${heard === 1 ? '' : 's'} heard; the recogniser's work ${share.toFixed(1)}% of the time on the page's own thread, slowest stretch ${worstMs.toFixed(0)} ms`;
}

/**
 * How much of the sound reached the recogniser: a page too busy to take a stretch in time loses it, and a phrase with
 * a hole in it is not heard. V0 takes the sound on the page's own thread, where the game draws; under 100% says a
 * thread of its own is needed (V1).
 */
export function arrivedLine(listenedMs: number, samples: number, rate: number): string {
  const share = listenedMs > 0 ? Math.min(100, (100 * samples) / ((listenedMs / 1000) * rate)) : 0;
  return `sound that arrived: ${share.toFixed(1)}% of the time listened${share < 98 ? ' (the page was too busy: some was lost)' : ''}`;
}

const wait = (win: Window, ms: number): Promise<void> => new Promise((done) => win.setTimeout(done, ms));

/**
 * The test. Resolves to its lines, the summary last. `said`: what to show while it runs. `stop.now`: set to end the
 * listening early. It never rejects: every way it can fail is a line.
 */
export async function voiceTest(doc: Document, win: Window, said: (line: string) => void, stop: { now: boolean }): Promise<string[]> {
  const lines = [`tested: ${new Date().toISOString()}`];
  let ctx: AudioContext | null = null;
  let stream: MediaStream | null = null;
  try {
    said('fetching the recogniser…');
    const { loadRecogniser } = await import('../voice/recogniser');
    const { phraseOf } = await import('../voice/phrases');
    const recogniser = await loadRecogniser(doc, win);
    lines.push(`recogniser: ready in ${(recogniser.readyMs / 1000).toFixed(1)} s`);
    lines.push(downloadLine(win.performance.getEntriesByType('resource') as PerformanceResourceTiming[]));
    said('asking for the microphone…');
    try {
      const got = await Promise.race([win.navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } }), wait(win, ANSWER_MS).then(() => null)]);
      if (!got) return [...lines, `NO MICROPHONE: no answer in ${ANSWER_MS / 1000} s`];
      stream = got;
    } catch (e) {
      return [...lines, micErrorLine(e)];
    }
    const Ctor = (win as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext ?? (win as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new Ctor();
    await ctx.resume().catch(() => undefined);
    const rate = ctx.sampleRate;
    const listener = recogniser.open();
    const node = ctx.createScriptProcessor(STRETCH, 1, 1);
    const mute = ctx.createGain();
    mute.gain.value = 0; // the node only runs while it leads somewhere: to the speaker, at nothing
    const began = win.performance.now();
    let lastLoud: number | null = null;
    let work = 0;
    let worst = 0;
    let heard = 0;
    let arrived = 0;
    node.onaudioprocess = (ev) => {
      const samples = new Float32Array(ev.inputBuffer.getChannelData(0));
      arrived += samples.length;
      const t0 = win.performance.now();
      const names = listener.feed(samples, rate);
      const t1 = win.performance.now();
      work += t1 - t0;
      worst = Math.max(worst, t1 - t0);
      for (const name of names) {
        heard++;
        const line = heardLine(t1 - began, phraseOf(name)?.say ?? name, lastLoud === null ? null : t1 - lastLoud);
        lines.push(line);
        said(`heard: ${line.trim()}`);
        console.info(`[voice] ${line.trim()}`);
      }
      let peak = 0;
      for (const v of samples) peak = Math.max(peak, Math.abs(v));
      if (peak >= LOUD) lastLoud = t1;
    };
    ctx.createMediaStreamSource(stream).connect(node);
    node.connect(mute).connect(ctx.destination);
    said(`listening for ${LISTEN_MS / 1000} s: say the commands`);
    while (!stop.now && win.performance.now() - began < LISTEN_MS) await wait(win, 200);
    node.onaudioprocess = null;
    node.disconnect();
    listener.close();
    const listened = win.performance.now() - began;
    lines.push(arrivedLine(listened, arrived, rate));
    lines.push(costLine(listened, work, worst, heard, rate));
  } catch (e) {
    lines.push(`NO RECOGNISER: ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}`);
  } finally {
    for (const t of stream?.getTracks() ?? []) t.stop();
    void ctx?.close().catch(() => undefined);
  }
  return lines;
}

/** Wire the row. `refresh`: writes the report again, with what the test found in it. */
export function installVoiceProbe(doc: Document, win: Window, refresh: () => void): void {
  const go = doc.querySelector<HTMLButtonElement>('#diag-voice-go');
  const out = doc.getElementById('diag-voice-out');
  const pop = doc.getElementById('diag-pop');
  if (!go || !out) return;
  let stop: { now: boolean } | null = null;
  go.addEventListener('click', () => {
    if (stop) {
      stop.now = true;
      return;
    }
    const mine = (stop = { now: false });
    go.textContent = 'stop';
    void voiceTest(doc, win, (line) => (out.textContent = line), mine).then((lines) => {
      stop = null;
      go.textContent = 'test recogniser';
      voiceLog.length = 0;
      voiceLog.push(...lines);
      out.textContent = lines[lines.length - 1] ?? '';
      if (pop && !pop.hidden) refresh(); // closed: the next opening writes the report anyway
    });
  });
}
