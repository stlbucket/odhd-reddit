/**
 * `recogniser`, a row of the diagnostics popup (docs/plan-voice.md, V0; owner 2026-12-04): can this device hear the
 * shepherd's commands? `test recogniser` fetches the recogniser (src/voice/recogniser.ts, loaded here on first use),
 * asks for each command in turn and counts how often it is heard right (`guidedLines`); `listen` takes whatever is
 * said for a minute. Both write each phrase heard, with how long after the sound stopped it answered, then what
 * the download weighed and what the listening cost the page. The lines go into the report, to be copied from each
 * device. The popup may be closed while it listens: a game played aloud beside it is the test of false commands.
 * Nothing heard is kept, sent or played: only the phrases' names and the times.
 */
import { micErrorLine } from './mic';

/** What the last test found, for the report (src/ui/diag.ts): empty until `test recogniser` is pressed. */
export const voiceLog: string[] = [];

const LISTEN_MS = 60000;
/** The guided test: each command is asked for this often, and this long is given to say it. */
export const ROUNDS = 2;
export const PROMPT_MS = 3500;
/** An answer belongs to the prompt on the page this long before it: nobody reads and says a phrase faster, and a late answer runs this far into the next. */
const REACTION_MS = 400;

/** One prompt of the guided test: what was asked for, and when (ms into the listening). */
export interface Prompt {
  say: string;
  cmd: string;
  at: number;
}
/** One answer of the recogniser's: the phrase, its command, and when. */
export interface Answer {
  say: string;
  cmd: string;
  at: number;
}

/** The commands to ask for: the first phrase of each command, `rounds` times over. */
export function promptsOf(phrases: readonly { say: string; cmd: string }[], rounds = ROUNDS): { say: string; cmd: string }[] {
  const first = phrases.filter((p, i) => phrases.findIndex((q) => q.cmd === p.cmd) === i);
  return Array.from({ length: rounds }, () => first).flat();
}

/**
 * What the guided test found: a line a command (how often it was heard when asked for, and what else was heard in
 * its place), then the total. An answer counts for the prompt that was on the page when it came (`REACTION_MS`).
 * Another phrase of the same command is right: `away to me` for `away`.
 */
export function guidedLines(prompts: readonly Prompt[], answers: readonly Answer[], endMs: number): string[] {
  const rows = new Map<string, { asked: number; right: number; wrong: string[] }>();
  let right = 0;
  let wrong = 0;
  prompts.forEach((p, i) => {
    const row = rows.get(p.say) ?? { asked: 0, right: 0, wrong: [] };
    rows.set(p.say, row);
    row.asked++;
    const to = (prompts[i + 1]?.at ?? endMs) + REACTION_MS;
    const mine = answers.filter((a) => a.at >= p.at + REACTION_MS && a.at < to);
    if (mine.some((a) => a.cmd === p.cmd)) {
      row.right++;
      right++;
    }
    for (const a of mine) {
      if (a.cmd === p.cmd) continue;
      row.wrong.push(a.say);
      wrong++;
    }
  });
  const lines = [...rows].map(([say, r]) => `${say.padEnd(11)} ${r.right} of ${r.asked}${r.wrong.length ? `, heard in its place: ${r.wrong.join(', ')}` : ''}`);
  return [...lines, `GUIDED: ${right} of ${prompts.length} heard right, ${prompts.length - right} missed, ${wrong} wrong`];
}
/** A level, 0 to 1, over which a stretch of sound counts as somebody speaking: the lag is counted from the last such stretch. */
const LOUD = 0.05;
/** A microphone that shows no prompt leaves the asking unanswered for good (src/ui/mic.ts). */
const ANSWER_MS = 30000;
/** Samples a stretch: about 43 ms at 48 kHz, so a lag is right to within that. */
const STRETCH = 2048;

const mb = (bytes: number): string => `${(bytes / 1e6).toFixed(1)} MB`;

/** How the sound was cut up: utterances tried, talk dropped as too long for a command, and the levels the cutting went by. */
export function cutLine(stats: { cut: number; tooLong: number; room: number; loudest: number } | null): string {
  if (!stats) return 'utterances: no sound came';
  return `utterances: ${stats.cut} tried, ${stats.tooLong} dropped as too long for a command; the room's level ${stats.room.toFixed(3)}, the loudest sound ${stats.loudest.toFixed(3)}`;
}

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

/**
 * What the listening cost: the recogniser's work as a share of the time listened and its slowest utterance, both on
 * its own thread (V1), and the longest the page's own thread was held by a stretch of sound (the cutting, which stays there).
 */
export function costLine(listenedMs: number, workMs: number, worstMs: number, heard: number, rate: number, pageMs: number): string {
  const share = listenedMs > 0 ? (100 * workMs) / listenedMs : 0;
  return `listened ${(listenedMs / 1000).toFixed(0)} s at ${rate} Hz: ${heard} phrase${heard === 1 ? '' : 's'} heard; the recogniser's work ${share.toFixed(1)}% of the time on a thread of its own, slowest utterance ${worstMs.toFixed(0)} ms; the page's own thread held ${pageMs.toFixed(1)} ms at most`;
}

/**
 * How much of the sound reached the recogniser: a page too busy to take a stretch in time loses it, and a phrase with
 * a hole in it is not heard. The sound is taken on the page's own thread, where the game draws; under 100% says
 * that wants a thread of its own too (an audio worklet).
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
export async function voiceTest(doc: Document, win: Window, said: (line: string) => void, stop: { now: boolean }, guided = false): Promise<string[]> {
  const lines = [`tested: ${new Date().toISOString()}, ${guided ? 'guided: each command asked for in turn' : 'free: whatever is said'}`];
  let ctx: AudioContext | null = null;
  let stream: MediaStream | null = null;
  try {
    said('fetching the recogniser…');
    const { loadRecogniser } = await import('../voice/recogniser');
    const { PHRASES, phraseOf } = await import('../voice/phrases');
    const recogniser = await loadRecogniser(doc, win);
    lines.push(`recogniser: ready in ${(recogniser.readyMs / 1000).toFixed(1)} s`);
    lines.push(downloadLine([...(win.performance.getEntriesByType('resource') as PerformanceResourceTiming[]), ...recogniser.fetched]));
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
    let lastLoud: number | null = null;
    let work = 0;
    let worst = 0;
    let heard = 0;
    let arrived = 0;
    let busiest = 0;
    const answers: Answer[] = [];
    let prompt: string | null = null;
    const began = win.performance.now();
    // each utterance is answered a moment after it ends, from the recogniser's own thread
    const listener = recogniser.open((a) => {
      work += a.workMs;
      worst = Math.max(worst, a.workMs);
      if (!a.name) return;
      const now = win.performance.now();
      heard++;
      const phrase = phraseOf(a.name);
      answers.push({ say: phrase?.say ?? a.name, cmd: phrase?.cmd ?? a.name, at: now - began });
      const line = heardLine(now - began, phrase?.say ?? a.name, lastLoud === null ? null : now - lastLoud);
      lines.push(line);
      said(prompt ? `${prompt}   ·   heard: ${phrase?.say ?? a.name}` : `heard: ${line.trim()}`);
      console.info(`[voice] ${line.trim()}`);
    });
    const node = ctx.createScriptProcessor(STRETCH, 1, 1);
    const mute = ctx.createGain();
    mute.gain.value = 0; // the node only runs while it leads somewhere: to the speaker, at nothing
    node.onaudioprocess = (ev) => {
      const samples = new Float32Array(ev.inputBuffer.getChannelData(0));
      arrived += samples.length;
      const t0 = win.performance.now();
      listener.feed(samples, rate);
      const t1 = win.performance.now();
      busiest = Math.max(busiest, t1 - t0);
      let peak = 0;
      for (const v of samples) peak = Math.max(peak, Math.abs(v));
      if (peak >= LOUD) lastLoud = t1;
    };
    ctx.createMediaStreamSource(stream).connect(node);
    node.connect(mute).connect(ctx.destination);
    if (guided) {
      const asked: Prompt[] = [];
      const list = promptsOf(PHRASES);
      for (const [i, p] of list.entries()) {
        if (stop.now) break;
        asked.push({ ...p, at: win.performance.now() - began });
        prompt = `SAY:  ${p.say}   (${i + 1} of ${list.length})`;
        said(prompt);
        for (let t = 0; t < PROMPT_MS && !stop.now; t += 100) await wait(win, 100);
      }
      prompt = null;
      await wait(win, REACTION_MS);
      lines.push(...guidedLines(asked, answers, win.performance.now() - began - REACTION_MS));
    } else {
      said(`listening for ${LISTEN_MS / 1000} s: say the commands`);
      while (!stop.now && win.performance.now() - began < LISTEN_MS) await wait(win, 200);
    }
    node.onaudioprocess = null;
    node.disconnect();
    listener.close();
    const listened = win.performance.now() - began;
    lines.push(cutLine(listener.stats()));
    lines.push(arrivedLine(listened, arrived, rate));
    lines.push(costLine(listened, work, worst, heard, rate, busiest));
  } catch (e) {
    lines.push(`NO RECOGNISER: ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}`);
  } finally {
    for (const t of stream?.getTracks() ?? []) t.stop();
    void ctx?.close().catch(() => undefined);
  }
  return lines;
}

/** Wire the row: `test recogniser` asks for each command in turn and counts, `listen` takes whatever is said for a minute. `refresh`: writes the report again, with what the test found in it. */
export function installVoiceProbe(doc: Document, win: Window, refresh: () => void): void {
  const go = doc.querySelector<HTMLButtonElement>('#diag-voice-go');
  const free = doc.querySelector<HTMLButtonElement>('#diag-voice-free');
  const out = doc.getElementById('diag-voice-out');
  const pop = doc.getElementById('diag-pop');
  if (!go || !free || !out) return;
  let stop: { now: boolean } | null = null;
  const wire = (btn: HTMLButtonElement, other: HTMLButtonElement, guided: boolean): void => {
    const name = btn.textContent ?? '';
    btn.addEventListener('click', () => {
      if (stop) {
        stop.now = true;
        return;
      }
      const mine = (stop = { now: false });
      btn.textContent = 'stop';
      other.disabled = true;
      const show = (line: string): void => {
        out.textContent = line;
        out.classList.toggle('say', line.startsWith('SAY:'));
      };
      void voiceTest(doc, win, show, mine, guided).then((lines) => {
        stop = null;
        btn.textContent = name;
        other.disabled = false;
        voiceLog.length = 0;
        voiceLog.push(...lines);
        show(lines[lines.length - 1] ?? '');
        if (pop && !pop.hidden) refresh(); // closed: the next opening writes the report anyway
      });
    });
  };
  wire(go, free, true);
  wire(free, go, false);
}
