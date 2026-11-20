import {
  keysEqual,
  subtitleDurationMs,
  type RuntimeLine,
  type RuntimeSlot,
  type SubtitleDefaults,
} from './data';
import { newSelectionState, selectEntry, type SelectionState } from './select';

/** What `say`/`bark` did with a request. */
export type SayResult =
  | 'playing'
  | 'queued'
  | 'missing'
  | 'cooldown'
  | 'busy';

/** What the queue asks the player to do. */
export type DialogueAction =
  | { kind: 'start'; line: RuntimeLine; durationMs: number }
  | { kind: 'stop'; line: RuntimeLine; reason: 'end' | 'interrupted' | 'skipped' | 'cleared' };

interface Pending {
  line: RuntimeLine;
  seq: number;
  /** After this, a still-busy `drop` line is dropped; `queue` lines wait for their turn. */
  deadline: number;
  queue: boolean;
}

interface Current {
  line: RuntimeLine;
  endsAt: number;
}

/**
 * The dialogue line queue (design §10 "Dialogue"): one line speaks at a time.
 *
 * - A request for a line in its `cooldown_ms` is dropped (`cooldown`).
 * - Nothing speaking: the line starts.
 * - Someone speaking: the new line **interrupts** when its `priority` is higher or its
 *   `interrupt.outranks` names the current speaker (case-insensitive). Otherwise it waits up to
 *   `interrupt.wait_ms` for the current line to end; still busy after that, `on_busy = drop`
 *   drops it and `queue` keeps it queued. With no wait and `drop`, it is dropped at once (`busy`).
 * - When a line ends, the waiting line with the highest priority (then the oldest) starts.
 * - `skip()` ends the current line (the skip key); `clear()` empties everything.
 *
 * Pure: time is passed in, the player carries out the returned actions.
 */
export class DialogueQueue {
  private current: Current | null = null;
  private pending: Pending[] = [];
  private lastSaid = new Map<string, number>();
  private barkState = new Map<string, SelectionState>();
  private seq = 0;

  constructor(
    private lines: readonly RuntimeLine[],
    private slots: readonly RuntimeSlot[],
    private subtitles: SubtitleDefaults,
  ) {}

  line(key: string): RuntimeLine | undefined {
    return this.lines.find((l) => keysEqual(l.key, key));
  }

  speaking(): RuntimeLine | null {
    return this.current?.line ?? null;
  }

  waiting(): RuntimeLine[] {
    return this.pending.map((p) => p.line);
  }

  /** How long a line holds the floor: its `duration_ms`, else the subtitle reading time. */
  durationOf(line: RuntimeLine): number {
    return line.duration_ms > 0 ? line.duration_ms : subtitleDurationMs(this.subtitles, line.text, null);
  }

  /** Request one line by key. */
  say(key: string, now: number, out: DialogueAction[]): SayResult {
    const line = this.line(key);
    if (!line) return 'missing';
    return this.request(line, now, out, false);
  }

  /**
   * A bark: one line of the pool whose slot is `event`, picked like a slot's variations (the
   * slot's selection rules, default no-repeat 1; lines in their cooldown are left out).
   */
  bark(event: string, now: number, draw: number, out: DialogueAction[]): { result: SayResult; line?: RuntimeLine } {
    const pool = this.lines
      .filter((l) => keysEqual(l.slot, event))
      .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    if (pool.length === 0) return { result: 'missing' };
    const ready = pool.map((l, i) => ({ l, i })).filter(({ l }) => !this.inCooldown(l, now));
    if (ready.length === 0) return { result: 'cooldown' };
    const slot = this.slots.find((s) => keysEqual(s.key, event));
    const pseudo: RuntimeSlot = {
      key: event,
      category: 'dialogue',
      bus: 'voice',
      playback: { space: 'two_d', priority: 128, ignores_time_dilation: false },
      select: slot?.select ?? { no_repeat: 1, pitch_spread_cents: 0, volume_spread_db: 0, cooldown_ms: 0 },
      sub_pools: [],
      params: [],
      stings: [],
      load: 'lazy',
      stand_in: false,
      entries: ready.map(({ l, i }) => ({ index: i, role: 'variant', file: l.file ?? '', gain_db: 0, duration_ms: 0 })),
    };
    const k = event.toLowerCase();
    const st = this.barkState.get(k) ?? newSelectionState();
    this.barkState.set(k, st);
    const sel = selectEntry(pseudo, st, null, now, draw);
    if ('silent' in sel) return { result: sel.silent === 'cooldown' ? 'cooldown' : 'missing' };
    const line = pool[sel.index]!;
    return { result: this.request(line, now, out, false), line };
  }

  /** Every line of a conversation, in `order`, each waiting for the one before. */
  conversation(id: string, now: number, out: DialogueAction[]): SayResult {
    const ls = this.lines
      .filter((l) => l.conversation && keysEqual(l.conversation.id, id))
      .sort((a, b) => a.conversation!.order - b.conversation!.order);
    if (ls.length === 0) return 'missing';
    let first: SayResult | null = null;
    for (const l of ls) {
      const r = this.request(l, now, out, true);
      first ??= r;
    }
    return first ?? 'missing';
  }

  skip(now: number, out: DialogueAction[]): void {
    if (!this.current) return;
    out.push({ kind: 'stop', line: this.current.line, reason: 'skipped' });
    this.current = null;
    this.next(now, out);
  }

  clear(out: DialogueAction[]): void {
    if (this.current) out.push({ kind: 'stop', line: this.current.line, reason: 'cleared' });
    this.current = null;
    this.pending = [];
  }

  /** Advance to `now`: end the current line, drop expired waiters, start the next. */
  update(now: number, out: DialogueAction[]): void {
    if (this.current && now >= this.current.endsAt) {
      out.push({ kind: 'stop', line: this.current.line, reason: 'end' });
      this.current = null;
    }
    if (this.current) {
      this.pending = this.pending.filter((p) => p.queue || now < p.deadline);
    } else {
      this.next(now, out);
    }
  }

  private inCooldown(line: RuntimeLine, now: number): boolean {
    const cd = line.cooldown_ms ?? 0;
    const last = this.lastSaid.get(line.key.toLowerCase());
    return cd > 0 && last != null && now - last < cd;
  }

  private outranks(line: RuntimeLine, cur: RuntimeLine): boolean {
    return line.priority > cur.priority || line.interrupt.outranks.some((s) => keysEqual(s, cur.speaker));
  }

  private request(line: RuntimeLine, now: number, out: DialogueAction[], forceQueue: boolean): SayResult {
    if (this.inCooldown(line, now)) return 'cooldown';
    if (!this.current && this.pending.length === 0) {
      this.start(line, now, out);
      return 'playing';
    }
    if (this.current && !forceQueue && this.outranks(line, this.current.line)) {
      out.push({ kind: 'stop', line: this.current.line, reason: 'interrupted' });
      this.current = null;
      this.start(line, now, out);
      return 'playing';
    }
    const queue = forceQueue || line.interrupt.on_busy === 'queue';
    if (!queue && line.interrupt.wait_ms <= 0) return 'busy';
    this.pending.push({ line, seq: this.seq++, deadline: now + line.interrupt.wait_ms, queue });
    if (!this.current) this.next(now, out);
    return 'queued';
  }

  private start(line: RuntimeLine, now: number, out: DialogueAction[]): void {
    const durationMs = this.durationOf(line);
    this.current = { line, endsAt: now + durationMs };
    this.lastSaid.set(line.key.toLowerCase(), now);
    out.push({ kind: 'start', line, durationMs });
  }

  private next(now: number, out: DialogueAction[]): void {
    if (this.current || this.pending.length === 0) return;
    let best = 0;
    for (let i = 1; i < this.pending.length; i++) {
      const p = this.pending[i]!;
      const b = this.pending[best]!;
      if (p.line.priority > b.line.priority || (p.line.priority === b.line.priority && p.seq < b.seq)) best = i;
    }
    const [p] = this.pending.splice(best, 1);
    this.start(p!.line, now, out);
  }
}
