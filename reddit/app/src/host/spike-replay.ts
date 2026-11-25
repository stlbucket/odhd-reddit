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
  | { kind: 'replayed'; answer: Extract<SpikeAnswer, { ok: true }> }
  | { kind: 'refused'; reason: string; message: string }
  | { kind: 'failed'; message: string };

type Fetcher = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ status: number; json(): Promise<unknown> }>;

/** Post the run, unless it is one the server would refuse anyway. Never throws. */
export async function sendRun(run: SpikeRun, fetcher: Fetcher): Promise<SpikeOutcome> {
  if (run.skipped) return { kind: 'skipped', why: run.skipped };
  const body: SpikeBody = { log: run.log, fingerprint: run.fingerprint, checkpoints: run.checkpoints, maths: run.maths };
  let status = 0;
  try {
    const res = await fetcher(SPIKE_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    status = res.status;
    const answer = (await res.json()) as SpikeAnswer;
    if (answer.ok === true) return { kind: 'replayed', answer };
    if (answer.ok === false && typeof answer.reason === 'string') return { kind: 'refused', reason: answer.reason, message: String(answer.message) };
    return { kind: 'failed', message: `HTTP ${status}: not the replay's answer` };
  } catch (error) {
    return { kind: 'failed', message: `${status ? `HTTP ${status}: ` : ''}${error instanceof Error ? error.message : String(error)}` };
  }
}

const NOT_SENT = {
  'not-fresh': 'this run began with "new" or a replay, which the server cannot replay. Close the post, open it again and pick the game from the start menu.',
  tuned: 'this run was played on settings changed by hand.',
};

/** The box's lines and its colour. `good`: everything compared is the same. `bad`: something differs. `none`: no comparison was made. */
export function readout(run: SpikeRun, outcome: SpikeOutcome | null, here?: SpikeVerdict | null | 'pending'): { tone: 'wait' | 'good' | 'bad' | 'none'; lines: string[] } {
  const log = run.log;
  const what = `${log.mode} seed ${log.seed} · ${log.ticks} ticks · ${log.inputs.length} inputs${log.demo ? ' · demo' : ''}${log.upright ? '' : ' · NOT the upright field'}`;
  if (outcome === null) return { tone: 'wait', lines: ['Spike B: sending the run…', what] };
  if (outcome.kind === 'skipped') return { tone: 'none', lines: ['Spike B: NOT SENT', what, NOT_SENT[outcome.why]] };
  if (outcome.kind === 'failed') return { tone: 'none', lines: ['Spike B: NO ANSWER', what, outcome.message, `phone: score ${log.claimed.score}, fingerprint ${run.fingerprint}`] };
  if (outcome.kind === 'refused') return { tone: 'none', lines: [`Spike B: REFUSED (${outcome.reason})`, what, outcome.message] };
  const a = outcome.answer;
  const same = (yes: boolean | null) => (yes === null ? 'not compared' : yes ? 'same' : 'DIFFERENT');
  const c = a.checkpoints;
  const lines = [
    `Spike B: ${a.same ? 'MATCH' : 'MISMATCH'}`,
    what,
    `score: phone ${a.claimed.score}, server ${a.replayed.score}: ${same(a.matches)}`,
    `penned: phone ${a.claimed.penned}, server ${a.replayed.penned}`,
    `fingerprint: phone ${a.claimedFingerprint ?? 'none'}, server ${a.fingerprint}: ${same(a.fingerprintMatches)}`,
    c.firstDiff === null ? `checkpoints: ${c.same} of ${c.sent} same` : `checkpoints: ${c.same} of ${c.sent} same; they part after tick ${c.lastSame ?? 0}, by tick ${c.firstDiff}`,
    `server replay: ${a.ms} ms · sim version ${a.simVersion}`,
    a.mathsDiffer === null ? 'maths: not compared' : a.mathsDiffer.length ? `maths: phone and server round ${a.mathsDiffer.join(', ')} differently` : 'maths: phone and server round every function alike',
  ];
  // after a mismatch the log is replayed on this device too: is it the log that is wrong, or do the two engines differ?
  if (here === 'pending') lines.push('replaying here…');
  else if (here === null) lines.push('replayed here: this log does not replay');
  else if (here) lines.push(here.same ? `replayed here: ends where this game did (${here.fingerprint}). The log is sound: the two engines differ` : `replayed here: ends at ${here.fingerprint}, NOT where this game did${here.checkpoints.firstDiff === null ? '' : ` (they part after tick ${here.checkpoints.lastSame ?? 0}, by tick ${here.checkpoints.firstDiff})`}. The recorder is at fault, not the engines`);
  return { tone: a.same ? 'good' : 'bad', lines };
}

const TONES = { wait: '#3a4650', good: '#1f6b3a', bad: '#a32a20', none: '#8a5a12' };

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
  show(document, readout(run, null));
  void sendRun(run, (url, init) => fetch(url, init)).then((outcome) => {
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
