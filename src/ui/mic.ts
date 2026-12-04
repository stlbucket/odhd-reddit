/**
 * `microphone`, a row of the diagnostics popup (owner 2026-12-04): can this page hear the player? A probe for voice
 * commands, before any are built: on Reddit the page is in Reddit's frame or its app's web view, and whether either
 * lets a page have the microphone is not written down anywhere. `micFacts` is what the page can tell without asking;
 * `micTest` asks for the microphone, listens for 3 seconds and says how loud it was. Both go into the report, to be
 * copied from each device. Nothing heard is kept, sent or played: only the loudest level, a number.
 */

/** What the last test found, for the report (src/ui/diag.ts): empty until `test microphone` is pressed. */
export const micLog: string[] = [];

const LISTEN_MS = 3000;
/** A web view that shows no prompt leaves the asking unanswered for good: the test gives up after this long. */
const ANSWER_MS = 30000;
/** The smallest WebAssembly module, the header alone: does the page's content policy let one be compiled? */
const WASM_EMPTY = [0, 97, 115, 109, 1, 0, 0, 0];

type Policy = { allowsFeature(feature: string): boolean };
type AudioCtor = new () => AudioContext;

function audioCtor(win: Window): AudioCtor | undefined {
  const w = win as unknown as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor };
  return w.AudioContext ?? w.webkitAudioContext;
}

/** What the page can tell without asking for anything: lines of the report. */
export function micFacts(win: Window, doc: Document): string[] {
  const md = win.navigator.mediaDevices as MediaDevices | undefined;
  const d = doc as Document & { featurePolicy?: Policy; permissionsPolicy?: Policy };
  const policy = d.permissionsPolicy ?? d.featurePolicy;
  const w = win as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown; WebAssembly?: unknown; AudioWorkletNode?: unknown };
  let allowed = 'cannot be read here';
  try {
    if (policy) allowed = String(policy.allowsFeature('microphone'));
  } catch {
    // an old policy object that does not know the word: left as it cannot be read
  }
  return [
    `secure context: ${String(win.isSecureContext)}, in a frame: ${win.top === win ? 'no' : 'yes'}`,
    `getUserMedia: ${typeof md?.getUserMedia === 'function' ? 'there' : md ? 'missing (mediaDevices has none)' : 'missing (no mediaDevices)'}`,
    `the frame's policy allows the microphone: ${allowed}`,
    `web audio: ${audioCtor(win) ? 'there' : 'missing'}, audio worklet: ${w.AudioWorkletNode ? 'there' : 'missing'}, WebAssembly: ${w.WebAssembly ? 'there' : 'missing'}`,
    `the browser's own speech recognition: ${w.SpeechRecognition ? 'there' : w.webkitSpeechRecognition ? 'there (webkit)' : 'missing'}`,
  ];
}

const WHY: Record<string, string> = {
  NotAllowedError: 'refused: by the player, the browser, the app or the frame the page is in',
  SecurityError: 'refused: the page is not allowed to ask',
  NotFoundError: 'no microphone found',
  NotReadableError: 'there is a microphone, but the system would not open it (in use, or the app has no leave)',
  AbortError: 'the browser gave up opening it',
  OverconstrainedError: 'no microphone fits what was asked for',
  TypeError: 'the asking itself was refused (not a secure page?)',
};

/** What a refused or failed asking says: the error's name as the browser gave it, and what that name means. */
export function micErrorLine(e: unknown): string {
  const err = e as { name?: unknown; message?: unknown } | null;
  const name = typeof err?.name === 'string' && err.name ? err.name : 'Error';
  const message = typeof err?.message === 'string' && err.message ? `: ${err.message}` : '';
  return `NO MICROPHONE: ${name}${message} (${WHY[name] ?? 'not a name this test knows'})`;
}

/** What the listening says: the loudest level heard, 0 to 1. A stream that is granted and silent is no microphone either. */
export function heardLine(peak: number, state: string): string {
  const level = peak.toFixed(3);
  if (peak < 0.005) return `MICROPHONE GRANTED BUT SILENT: peak level ${level} over ${LISTEN_MS / 1000} s (audio context ${state})`;
  return `MICROPHONE WORKS: peak level ${level} over ${LISTEN_MS / 1000} s (audio context ${state})`;
}

const wait = (win: Window, ms: number): Promise<void> => new Promise((done) => win.setTimeout(done, ms));

async function permissionLine(win: Window): Promise<string> {
  try {
    const status = await win.navigator.permissions.query({ name: 'microphone' as PermissionName });
    return `permission before asking: ${status.state}`;
  } catch (e) {
    return `permission before asking: cannot be read (${(e as Error)?.name ?? 'no permissions API'})`;
  }
}

async function wasmLine(win: Window): Promise<string> {
  try {
    await (win as unknown as { WebAssembly: typeof WebAssembly }).WebAssembly.instantiate(new Uint8Array(WASM_EMPTY));
    return 'WebAssembly: a module compiles';
  } catch (e) {
    return `WebAssembly: refused (${(e as Error)?.name ?? 'missing'})`;
  }
}

/** Listen to a stream for `LISTEN_MS` and answer the loudest level in it, 0 to 1, with the audio context's state. */
async function listen(win: Window, stream: MediaStream, said: (line: string) => void): Promise<string> {
  const Ctor = audioCtor(win);
  if (!Ctor) return 'MICROPHONE GRANTED: no web audio here to measure it with';
  const ctx = new Ctor();
  try {
    await ctx.resume().catch(() => undefined);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    // to the analyser and nowhere else: nothing heard is played
    ctx.createMediaStreamSource(stream).connect(analyser);
    const buf = new Uint8Array(analyser.fftSize);
    let peak = 0;
    for (let t = 0; t < LISTEN_MS; t += 100) {
      await wait(win, 100);
      analyser.getByteTimeDomainData(buf);
      let now = 0;
      for (const v of buf) now = Math.max(now, Math.abs(v - 128) / 128);
      peak = Math.max(peak, now);
      said(`listening, say something: level ${now.toFixed(2)}`);
    }
    return `${heardLine(peak, ctx.state)}, ${ctx.sampleRate} Hz`;
  } finally {
    void ctx.close().catch(() => undefined);
  }
}

/**
 * The test: ask for the microphone and listen. Resolves to its lines, the verdict last. `said`: what to show while it
 * runs. It never rejects: every way it can fail is a line.
 */
export async function micTest(win: Window, said: (line: string) => void = () => undefined): Promise<string[]> {
  const lines = [`tested: ${new Date().toISOString()}`, await permissionLine(win), await wasmLine(win)];
  const md = win.navigator.mediaDevices as MediaDevices | undefined;
  if (typeof md?.getUserMedia !== 'function') return [...lines, 'NO MICROPHONE: this page has no getUserMedia to ask with'];
  said('asking for the microphone…');
  let stream: MediaStream | 'late';
  try {
    stream = await Promise.race([md.getUserMedia({ audio: true }), wait(win, ANSWER_MS).then(() => 'late' as const)]);
  } catch (e) {
    return [...lines, micErrorLine(e)];
  }
  if (stream === 'late') return [...lines, `NO MICROPHONE: no answer in ${ANSWER_MS / 1000} s (no prompt was shown, or it was left unanswered)`];
  try {
    const track = stream.getAudioTracks()[0];
    const s = track?.getSettings?.() ?? {};
    lines.push(`stream: ${stream.getAudioTracks().length} audio track, ${track?.readyState ?? 'none'}${track?.muted ? ', muted' : ''}, echo cancellation ${String(s.echoCancellation ?? '?')}, noise suppression ${String(s.noiseSuppression ?? '?')}`);
    lines.push(await listen(win, stream, said));
  } catch (e) {
    lines.push(`MICROPHONE GRANTED: listening failed (${(e as Error)?.name ?? 'Error'}: ${(e as Error)?.message ?? ''})`);
  } finally {
    for (const t of stream.getTracks()) t.stop();
  }
  return lines;
}

/** Wire the row. `refresh`: writes the report again, with what the test found in it. */
export function installMic(doc: Document, win: Window, refresh: () => void): void {
  const go = doc.querySelector<HTMLButtonElement>('#diag-mic-go');
  const out = doc.getElementById('diag-mic-out');
  if (!go || !out) return;
  go.addEventListener('click', () => {
    go.disabled = true;
    void micTest(win, (line) => (out.textContent = line)).then((lines) => {
      micLog.length = 0;
      micLog.push(...lines);
      out.textContent = lines[lines.length - 1] ?? '';
      console.info(`[mic] ${out.textContent}`);
      go.disabled = false;
      refresh();
    });
  });
}
