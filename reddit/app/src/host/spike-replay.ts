import type { SpikeBody, SpikeRun, SpikeVerdict } from '../../../../src/game/spike';

/**
 * THROWAWAY (reddit/docs/plan.md, Spike B; issue #44): M5 deletes this file with the endpoint.
 *
 * What Reddit does when the game says a run ended (the host's `spikeRunEnded`): post the run to this app's server,
 * which replays it (src/server/routes/replay.ts), and show the answer in a small box over the top of the pasture,
 * because a phone in Reddit's app has no console. `sendRun` and `readout` touch no page, so they are tested in Node.
 */

export const SPIKE_URL = '/api/spike/replay';

/** The server's answer (src/server/routes/replay.ts `ReplayResponse`; that file imports the server's packages, so the shape is repeated here). */
export type SpikeAnswer = ({ ok: true; simVersion: number; ms: number } & SpikeVerdict) | { ok: false; reason: string; message: string };

export type SpikeOutcome =
  | { kind: 'skipped'; why: 'not-fresh' | 'tuned' }
  | { kind: 'replayed'; answer: Extract<SpikeAnswer, { ok: true }>; ms: number }
  | { kind: 'refused'; reason: string; message: string }
  /** No verdict came back: the request failed, was cut off, or took longer than this page waits. Not a mismatch. */
  | { kind: 'failed'; message: string; ms: number; timedOut: boolean };

type Fetcher = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ status: number; json(): Promise<unknown> }>;

/** How long the page waits for the server: past Devvit's 30 s limit on a request, so the limit's own error shows if there is one. */
export const SEND_TIMEOUT_MS = 45_000;

/**
 * Post the run, unless it is one the server would refuse anyway. Never throws. `ms` is the wait as this page saw it.
 */
export async function sendRun(
  run: SpikeRun,
  fetcher: Fetcher,
  timeoutMs = SEND_TIMEOUT_MS,
  now: () => number = () => performance.now(),
): Promise<SpikeOutcome> {
  if (run.skipped) return { kind: 'skipped', why: run.skipped };
  const body: SpikeBody = { log: run.log, fingerprint: run.fingerprint, checkpoints: run.checkpoints, maths: run.maths, engineMaths: run.engineMaths };
  const began = now();
  const took = () => Math.round(now() - began);
  let status = 0;
  const asked = (async (): Promise<SpikeOutcome> => {
    try {
      const res = await fetcher(SPIKE_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      status = res.status;
      const answer = (await res.json()) as SpikeAnswer;
      if (answer.ok === true) return { kind: 'replayed', answer, ms: took() };
      if (answer.ok === false && typeof answer.reason === 'string') return { kind: 'refused', reason: answer.reason, message: String(answer.message) };
      return { kind: 'failed', message: `HTTP ${status}: not the replay's answer`, ms: took(), timedOut: false };
    } catch (error) {
      return { kind: 'failed', message: `${status ? `HTTP ${status}: ` : ''}${error instanceof Error ? error.message : String(error)}`, ms: took(), timedOut: false };
    }
  })();
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ kind: 'failed', message: `no answer in ${Math.round(timeoutMs / 1000)} s: this page stopped waiting`, ms: took(), timedOut: true }), timeoutMs);
    void asked.then((outcome) => {
      clearTimeout(timer);
      resolve(outcome);
    });
  });
}

const NOT_SENT = {
  'not-fresh': 'this run began with "new" or a replay, which the server cannot replay. Close the post, open it again and pick the game from the start menu.',
  tuned: 'this run was played on settings changed by hand.',
};

const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const maths = (differ: string[] | null) => (differ === null ? 'not compared' : differ.length ? `phone and server DIFFER in ${differ.join(', ')}` : 'phone and server alike');

/**
 * The box's lines and its colour. `good`: everything compared is the same. `part`: the same as far as the server
 * got before its time ran out. `bad`: something differs. `none`: no comparison was made (not sent, refused, no
 * answer): that is never a mismatch, and the box says so. `waited`: milliseconds waited so far, while sending.
 */
export function readout(run: SpikeRun, outcome: SpikeOutcome | null, here?: SpikeVerdict | null | 'pending', waited = 0): { tone: 'wait' | 'good' | 'part' | 'bad' | 'none'; lines: string[] } {
  const log = run.log;
  const what = `${log.mode} seed ${log.seed} · ${run.sheep} sheep · ${log.ticks} ticks · ${log.inputs.length} inputs${log.demo ? ' · demo' : ''}${log.upright ? '' : ' · NOT the upright field'}`;
  const phone = `phone: score ${log.claimed.score}, penned ${log.claimed.penned}, fingerprint ${run.fingerprint}`;
  if (outcome === null) return { tone: 'wait', lines: [`Spike B: sending the run… ${Math.floor(waited / 1000)} s`, what, 'the server replays every tick: a long run with a big flock can take 20 s'] };
  if (outcome.kind === 'skipped') return { tone: 'none', lines: ['Spike B: NOT SENT', what, NOT_SENT[outcome.why]] };
  if (outcome.kind === 'failed') {
    return {
      tone: 'none',
      lines: [
        `Spike B: NO ANSWER after ${secs(outcome.ms)} (not a mismatch)`,
        what,
        outcome.message,
        outcome.timedOut || outcome.ms >= 25_000 ? 'the server most likely ran out of time on this replay (Reddit ends a request at 30 s): nothing was compared' : 'the request failed: nothing was compared',
        phone,
      ],
    };
  }
  if (outcome.kind === 'refused') return { tone: 'none', lines: [`Spike B: REFUSED (${outcome.reason}) (not a mismatch)`, what, outcome.message] };
  const a = outcome.answer;
  const same = (yes: boolean | null) => (yes === null ? 'not compared' : yes ? 'same' : 'DIFFERENT');
  const c = a.checkpoints;
  const title = a.gaveUp ? (a.same ? 'Spike B: MATCH SO FAR (the server ran out of time)' : 'Spike B: MISMATCH') : `Spike B: ${a.same ? 'MATCH' : 'MISMATCH'}`;
  const lines = [title, what];
  if (a.gaveUp) lines.push(`the server stopped at tick ${a.ticksReplayed} of ${log.ticks}: no final score or fingerprint`, phone);
  else lines.push(`score: phone ${a.claimed.score}, server ${a.replayed?.score}: ${same(a.matches)}`, `penned: phone ${a.claimed.penned}, server ${a.replayed?.penned}`, `fingerprint: phone ${a.claimedFingerprint ?? 'none'}, server ${a.fingerprint}: ${same(a.fingerprintMatches)}`);
  lines.push(
    c.firstDiff === null ? `checkpoints: ${c.same} of ${c.sent} same` : `checkpoints: ${c.same} of ${c.sent} same; they part after tick ${c.lastSame ?? 0}, by tick ${c.firstDiff}`,
    `server replay: ${a.ms} ms, ${(a.ms / Math.max(1, a.ticksReplayed)).toFixed(3)} ms a tick, ${a.sheep} sheep · waited ${secs(outcome.ms)} · sim version ${a.simVersion}`,
    `sim maths (stdlib): ${maths(a.mathsDiffer)}`,
    `engine maths (not used by the sim): ${maths(a.engineMathsDiffer)}`,
  );
  // after a mismatch the log is replayed on this device too: is it the log that is wrong, or do the two engines differ?
  if (here === 'pending') lines.push('replaying here…');
  else if (here === null) lines.push('replayed here: this log does not replay');
  else if (here) {
    const far = here.gaveUp ? `, as far as tick ${here.ticksReplayed} (this device stopped there)` : '';
    const where = here.checkpoints.firstDiff === null ? '' : ` (they part after tick ${here.checkpoints.lastSame ?? 0}, by tick ${here.checkpoints.firstDiff})`;
    lines.push(here.same ? `replayed here: ends where this game did${far}. The log is sound: the two engines differ` : `replayed here: NOT where this game did${where}. The recorder is at fault, not the engines`);
  }
  return { tone: !a.same ? 'bad' : a.gaveUp ? 'part' : 'good', lines };
}

const TONES = { wait: '#3a4650', good: '#1f6b3a', part: '#1c6470', bad: '#a32a20', none: '#8a5a12' };

/** Draw the box (one per page: the next run's takes its place). A tap puts it away. */
function show(doc: Document, r: ReturnType<typeof readout>): void {
  let box = doc.getElementById('spike-readout');
  if (!box) {
    box = doc.createElement('div');
    box.id = 'spike-readout';
    Object.assign(box.style, {
      position: 'fixed',
      top: '30px',
      left: '8px',
      right: '8px',
      zIndex: '2000',
      padding: '8px 10px',
      borderRadius: '8px',
      color: '#fff',
      font: '12px/1.45 ui-monospace, Menlo, monospace',
      whiteSpace: 'pre-wrap',
      overflowWrap: 'anywhere',
      boxShadow: '0 4px 16px rgba(0, 0, 0, 0.5)',
      userSelect: 'text',
    });
    const el = box;
    box.addEventListener('click', () => el.remove());
    doc.body.append(box);
  }
  box.dataset.tone = r.tone;
  box.style.background = TONES[r.tone];
  box.textContent = [...r.lines, '(tap to put this away)'].join('\n');
}

/** The host's `spikeRunEnded` on Reddit. */
export function spikeRunEnded(run: SpikeRun, replayHere: () => SpikeVerdict | null): void {
  const done = (r: ReturnType<typeof readout>) => {
    console.info(`[spike] ${r.lines.join(' | ')}`);
    show(document, r);
  };
  // the seconds count up in the box while the server replays
  const began = performance.now();
  const waiting = () => show(document, readout(run, null, undefined, performance.now() - began));
  const timer = run.skipped ? 0 : setInterval(waiting, 1000);
  waiting();
  void sendRun(run, (url, init) => fetch(url, init)).then((outcome) => {
    clearInterval(timer);
    if (outcome.kind !== 'replayed' || outcome.answer.same) return done(readout(run, outcome));
    show(document, readout(run, outcome, 'pending'));
    // once the box is drawn: the replay holds the page still for as long as it takes
    setTimeout(() => {
      let here: SpikeVerdict | null = null;
      try {
        here = replayHere();
      } catch (error) {
        console.warn('[spike] the replay on this device threw:', error);
      }
      done(readout(run, outcome, here));
    }, 50);
  });
}
