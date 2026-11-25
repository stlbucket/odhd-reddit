import { MODE_INFO, type Mode } from '../game/modes';
import { Playback } from '../game/playback';
import { lengthOf, type ListedRecording, recordingOf, whyNotRecorded } from '../game/recording';
import { RECORDINGS } from '../game/recordings';
import type { Session } from '../game/session';
import { copyBox } from './diag';
import { esc } from './format';

/**
 * REPLAY MODE (issue #46): capture the game just played, and watch recorded games.
 *
 * A switch in the diagnostics popup (the start menu's `diagnostics` button), off by default and kept with the other
 * settings. Off, nothing of this shows, and neither this module nor the recordings are loaded: the page imports it
 * the first time the switch is on (app.ts `syncReplay`), so it is a chunk of its own with the recordings in it, and
 * the main script does not carry them. On, the page gets a bar with two things:
 *   recorded games   a dropdown of the recordings this page can play (its field, upright or not, and the host's games);
 *                    picking one starts it on a new sim, at any time
 *   capture last game  copies the last finished run as one block of JSON (src/game/recording.ts), logs it under
 *                    `[replay]` and shows it in a text box to copy by hand; a run that will not replay (one played on settings changed by hand) is not copied,
 *                    and the button and the line say why
 * and a line over the foot of the pasture that says what is being replayed and, at its end, whether the game came to
 * the recording's fingerprint: "replayed exactly" or "DID NOT replay exactly".
 *
 * The bar sits beside the demo button on the landscape page, and on the upright page in a row of its own between the
 * pasture and the command pad, where it covers neither. It is a setting of the page, the same wherever the game runs,
 * and nothing here calls a server.
 */
export interface ReplayHost {
  session: Session;
  /** The games this page offers (src/ui/host.ts `modes`). */
  modes: readonly Mode[];
  /** The page is laid out upright: the field its recordings must be of. */
  upright(): boolean;
  on(): boolean;
  /** Start a recorded game through the picture (app.ts `playRecording`): the page makes way, `start` begins it. Why not, or null. */
  play(start: () => string | null): string | null;
}

/** What the dropdown lists: the recordings of this page's field and of the games it offers, in the list's order. */
export function playable(list: readonly ListedRecording[], upright: boolean, modes: readonly Mode[]): ListedRecording[] {
  return list.filter((r) => r.log.upright === upright && modes.includes(r.log.mode));
}

export const optionLabel = (r: ListedRecording): string => `${r.title} · ${MODE_INFO[r.log.mode].title} · ${lengthOf(r.log.ticks)}`;

/** What the capture button says for the last finished run (`why`: `whyNotRecorded`). */
export function captureLabel(hasRun: boolean, why: string | null): string {
  return !hasRun ? 'capture last game' : why ? 'cannot capture' : 'capture last game';
}

const PLACEHOLDER = 'recorded games…';

export class ReplayUI {
  private readonly bar: HTMLElement;
  private readonly pick: HTMLSelectElement;
  private readonly captureBtn: HTMLButtonElement;
  private readonly sayEl: HTMLElement;
  private readonly list: readonly ListedRecording[] = RECORDINGS;
  private shown: ListedRecording[] = [];
  private playback: Playback | null = null;
  private title = '';
  private sayHtml = '';
  /** A line that is not the playback's (why a run was not captured), and when it goes (performance.now() ms). */
  private note = '';
  private noteUntil = 0;
  private label = '';

  constructor(
    private readonly doc: Document,
    private readonly host: ReplayHost,
  ) {
    this.sayEl = doc.createElement('div');
    this.sayEl.id = 'replay-say';
    doc.getElementById('stage')?.appendChild(this.sayEl);
    this.bar = doc.createElement('div');
    this.bar.id = 'replay-bar';
    this.pick = doc.createElement('select');
    this.pick.id = 'replay-pick';
    this.pick.title = 'recorded games: pick one to watch it played back exactly as it went; any command of yours takes the dog back';
    this.pick.setAttribute('aria-label', 'recorded games');
    this.pick.addEventListener('change', () => this.picked());
    this.captureBtn = doc.createElement('button');
    this.captureBtn.id = 'replay-capture';
    this.captureBtn.type = 'button';
    this.captureBtn.addEventListener('click', () => {
      this.captureBtn.blur();
      this.capture();
    });
    this.bar.append(this.pick, this.captureBtn);
    console.info(`[replay] replay mode: ${this.list.length} recorded games`);
    this.place(host.upright());
  }

  /** Lay the bar out for the page as it now is, and list what that page can play. */
  place(upright: boolean): void {
    const doc = this.doc;
    if (upright) doc.getElementById('app')?.insertBefore(this.bar, doc.getElementById('side'));
    else doc.querySelector('#center-stack .aux')?.after(this.bar);
    this.fill();
  }

  private fill(): void {
    this.shown = playable(this.list, this.host.upright(), this.host.modes);
    const first = this.shown.length ? PLACEHOLDER : 'no recorded games for this page';
    this.pick.innerHTML = `<option value="">${esc(first)}</option>` + this.shown.map((r) => `<option value="${esc(r.id)}">${esc(optionLabel(r))}</option>`).join('');
    this.pick.disabled = this.shown.length === 0;
    this.pick.value = this.playback?.state === 'playing' ? ((this.playback.recording as Partial<ListedRecording>).id ?? '') : '';
  }

  private picked(): void {
    const r = this.shown.find((e) => e.id === this.pick.value);
    this.pick.blur(); // the arrow keys are the dog's again, not the list's
    if (!r) return;
    const p = new Playback(this.host.session, r, () => this.changed());
    const no = this.host.play(() => p.start());
    if (no) {
      this.pick.value = '';
      this.say(`not played: ${no}`);
      console.info(`[replay] not played: ${r.id}: ${no}`);
      return;
    }
    this.playback = p;
    this.title = r.title;
    this.note = '';
    console.info(`[replay] playing ${r.id}: ${r.log.mode} seed ${r.log.seed}, ${r.log.ticks} ticks, ${r.log.inputs.length} inputs`);
  }

  /** The playback ended or was taken. */
  private changed(): void {
    const p = this.playback;
    if (!p) return;
    this.pick.value = '';
    if (p.state === 'exact') console.info(`[replay] replayed exactly: ${this.title}, fingerprint ${p.endedAt}`);
    else if (p.state === 'differs') console.warn(`[replay] DID NOT replay exactly: ${this.title}: the game ended at fingerprint ${p.endedAt}, the recording says ${p.recording.fingerprint}`);
    else {
      console.info(`[replay] taken at tick ${this.host.session.runTick}: ${this.title}`);
      this.playback = null;
      this.say('replay ended: the dog is yours');
    }
  }

  /** A line for a few seconds. */
  private say(text: string): void {
    this.note = text;
    this.noteUntil = performance.now() + 6000;
  }

  /** The last finished run as a block: copied, logged and shown; or why not. */
  capture(): void {
    const run = this.host.session.lastRun;
    if (!run) return this.say('no game has finished yet');
    const why = whyNotRecorded(run.log);
    if (why) {
      console.info(`[replay] not captured: ${why}`);
      return this.say(`not captured: this game ${why}`);
    }
    const text = JSON.stringify(recordingOf(run));
    console.info(`[replay] ${text}`);
    this.showBlock(text, `${MODE_INFO[run.log.mode].title}, seed ${run.log.seed}, ${lengthOf(run.log.ticks)}, ${run.log.inputs.length} commands, score ${run.log.claimed.score}`);
  }

  /** The block in a text box, copied if the page may: a phone inside an app's web view may refuse, and then it is copied by hand. */
  private showBlock(text: string, what: string): void {
    const doc = this.doc;
    doc.getElementById('replay-pop')?.remove();
    const pop = doc.createElement('div');
    pop.id = 'replay-pop';
    pop.innerHTML = `<div class="box" role="dialog" aria-modal="true" aria-label="captured game"><p class="what"><b>captured:</b> ${esc(what)}</p>
      <textarea readonly spellcheck="false" aria-label="the recording"></textarea>
      <p class="state" aria-live="polite"></p>
      <div class="btns"><button type="button" id="replay-pop-close">close</button><button type="button" id="replay-pop-copy">copy</button></div></div>`;
    doc.body.appendChild(pop);
    const out = pop.querySelector('textarea')!;
    const state = pop.querySelector<HTMLElement>('.state')!;
    out.value = text;
    const copy = () =>
      void copyBox(out, doc).then((ok) => {
        state.textContent = ok ? 'copied to the clipboard: paste it to Claude Code' : 'not copied: press and hold the text, select all, copy';
        state.classList.toggle('bad', !ok);
      });
    pop.querySelector('#replay-pop-copy')!.addEventListener('click', copy);
    pop.querySelector('#replay-pop-close')!.addEventListener('click', () => pop.remove());
    copy(); // inside the tap that asked for it
  }

  /** Once per rendered frame: the button's state and the line. */
  frame(): void {
    if (!this.host.on()) return;
    const s = this.host.session;
    const why = s.lastRun ? whyNotRecorded(s.lastRun.log) : null;
    const label = captureLabel(!!s.lastRun, why);
    if (label !== this.label || this.captureBtn.disabled !== !s.lastRun) {
      this.label = label;
      this.captureBtn.textContent = label;
      this.captureBtn.disabled = !s.lastRun;
      this.captureBtn.classList.toggle('no', !!why);
    }
    const title = !s.lastRun ? 'capture last game: nothing to capture until a game has finished' : why ? `the last game cannot be captured: it ${why}` : 'capture last game: copy the game that just finished, to paste to Claude Code';
    if (this.captureBtn.title !== title) this.captureBtn.title = title;

    const p = this.playback;
    if (p && p.state !== 'playing' && s.playbackRun !== s.sim.run) this.playback = null; // a new run began: the verdict was the last one's
    let html = '';
    if (this.note && performance.now() < this.noteUntil) html = esc(this.note);
    else if (this.playback) {
      const q = this.playback;
      const t = esc(this.title);
      if (q.state === 'playing') html = `<b>REPLAY</b>${t} <span class="t">${lengthOf(q.ticks)} / ${lengthOf(q.recording.log.ticks)}</span>`;
      else if (q.state === 'exact') html = `<b class="ok">replayed exactly</b>${t}`;
      else if (q.state === 'differs') html = `<b class="bad">DID NOT replay exactly</b>${t} <span class="t">${esc(q.endedAt)} ≠ ${esc(q.recording.fingerprint)}</span>`;
    }
    if (html !== this.sayHtml) {
      this.sayHtml = html;
      this.sayEl.innerHTML = html;
      this.sayEl.classList.toggle('on', html !== '');
    }
  }
}
