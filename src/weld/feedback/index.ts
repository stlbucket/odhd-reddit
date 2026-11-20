// @weld/feedback: the in-game Report bug dialog for web (three.js) games.
//
//   import { WeldFeedback } from '@weld/feedback';
//   WeldFeedback.init({ canvas: renderer.domElement, beforeCapture: () => renderer.render(scene, camera) });
//   button.onclick = () => WeldFeedback.open();
//
// The log tail starts when this module loads: console.debug/log/info/warn/error and uncaught
// errors and rejections go into a 512 KB ring (redacted when it's read), so a game's own output
// reaches its reports with no extra work (#977). `init({ captureConsole: false })` stops it.
//
// Stamped builds (`weld-build.json` beside index.html) seal each report to the game's hub and
// post it to the relay; unstamped builds (`pnpm dev`) post to the Weld node on this computer.
// Contract: docs/contracts/feedback.md; design: docs/design/feedback.md §3.5.
import { FeedbackClient, type ClientDeps, type Draft, type Outcome } from './client';
import { LogRing, captureConsole, cleanMetadata, gpuName, osName, pageUrl, screenshot } from './capture';
import { showDialog } from './dialog';
import { loadStamp } from './stamp';
import { indexedQueue, localKV, type KV, type QueueStore } from './storage';
import { solveTurnstile } from './turnstile';
import { CUSTOM_FIELDS_MAX, type BuildStamp, type ReportMetadata } from './types';

export * from './types';
export { FeedbackClient, backoff } from './client';
export type { ClientDeps, ClientOptions, Draft, Outcome, Built } from './client';
export { redact } from './redact';
export { seal, open as hpkeOpen, hpkeInfo } from './hpke';
export { joinPlaintext, splitPlaintext, canonicalJson } from './plaintext';
export { stampProblems, loadStamp } from './stamp';
export { LogRing } from './capture';
export { memoryKV, memoryQueue } from './storage';

export interface InitOptions {
  /** The game's canvas (three.js: `renderer.domElement`). */
  canvas?: HTMLCanvasElement;
  /** Runs right before the screenshot: render a frame so a WebGL canvas can be read. */
  beforeCapture?: () => void;
  /** The game's name, for "Follow <game> for news" (default: the stamp's). */
  gameName?: string;
  /** The game has an approved public page: offer "Follow <game> for news" (Decision 5). */
  publicPage?: boolean;
  /** The game's privacy notice (https), linked in the dialog beside Weld's page for players. */
  privacyUrl?: string;
  /** Dev builds: the game's project id (`prj_…`), when the game knows it. */
  game?: string;
  /** Dev builds: the Weld node's port (default 7421). */
  nodePort?: number;
  /** Engine version for the metadata (three.js: `THREE.REVISION`). */
  engineVersion?: string;
  /** Tee the console into the log tail (default true; it starts when the module loads). */
  captureConsole?: boolean;
  /** Use this stamp instead of fetching `weld-build.json` (`null`: a dev build). */
  stamp?: BuildStamp | null;
  fetch?: typeof fetch;
  kv?: KV;
  queue?: QueueStore;
}

export interface OpenOptions {
  title?: string;
  text?: string;
}

export type FeedbackEvent = 'opened' | 'closed' | 'sent' | 'queued' | 'failed';
export type Listener = (detail: { report_id?: string; status?: Outcome['status']; code?: string; message?: string }) => void;

const CONSENT_KEY = 'weld-feedback:consent';

class Feedback {
  private client: FeedbackClient | null = null;
  private ready: Promise<FeedbackClient> | null = null;
  private opts: InitOptions = {};
  private ring = new LogRing();
  private undoConsole: (() => void) | null = null;
  private context: Record<string, string> = {};
  private skin: Record<string, string> = {};
  private listeners = new Map<FeedbackEvent, Set<Listener>>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private kv: KV = localKV();
  private openDialog: { close(): void } | null = null;

  /** Start capturing the console, read the stamp, send anything queued. Safe to call again. */
  init(opts: InitOptions = {}): Promise<FeedbackClient> {
    this.opts = { ...this.opts, ...opts };
    if (opts.kv) this.kv = opts.kv;
    if (this.opts.captureConsole === false) {
      this.undoConsole?.();
      this.undoConsole = null;
    } else this.captureLog();
    this.ready = (async () => {
      const f = this.opts.fetch ?? fetch.bind(globalThis);
      const stamp = 'stamp' in this.opts ? (this.opts.stamp ?? null) : await loadStamp(f);
      const deps: ClientDeps = {
        fetch: f,
        kv: this.kv,
        queue: this.opts.queue ?? indexedQueue(),
        now: () => Date.now(),
        turnstile: (url, game, build) => solveTurnstile(url, game, build, { mount: this.turnstileMount() }),
      };
      this.client = new FeedbackClient({ stamp, game: this.opts.game, nodePort: this.opts.nodePort }, deps);
      if (typeof window !== 'undefined') window.addEventListener('online', this.onOnline);
      void this.flush();
      return this.client;
    })();
    return this.ready;
  }

  /** Start teeing the console and uncaught errors into the log tail (done on load; idempotent). */
  captureLog(): void {
    if (this.undoConsole || typeof console === 'undefined') return;
    this.undoConsole = captureConsole(this.ring, console, typeof window !== 'undefined' ? window : undefined);
  }

  /** The log tail a report would carry now: the newest lines within 512 KB, redacted. */
  logTail(): string {
    return this.ring.text();
  }

  private onOnline = () => void this.flush();

  private turnstileMount(): HTMLElement | undefined {
    return (this.openDialog as { root?: HTMLElement } | null)?.root?.querySelector<HTMLElement>('.weld-fb-dialog') ?? undefined;
  }

  /** Add a game-specific field to every report (at most 20; values up to 256 characters). */
  addContext(key: string, value: string | number | boolean): void {
    if (!(key in this.context) && Object.keys(this.context).length >= CUSTOM_FIELDS_MAX) return;
    this.context[key] = String(value);
  }

  /** CSS variables for the dialog, e.g. `{ '--weld-fb-accent': '#e4572e' }`. */
  setSkin(vars: Record<string, string>): void {
    for (const [k, v] of Object.entries(vars)) if (k.startsWith('--weld-fb-')) this.skin[k] = v;
  }

  on(event: FeedbackEvent, fn: Listener): () => void {
    let s = this.listeners.get(event);
    if (!s) this.listeners.set(event, (s = new Set()));
    s.add(fn);
    return () => s!.delete(fn);
  }

  private emit(event: FeedbackEvent, detail: Parameters<Listener>[0] = {}): void {
    for (const fn of this.listeners.get(event) ?? []) {
      try {
        fn(detail);
      } catch {
        /* a listener never breaks the dialog */
      }
    }
    if (typeof window !== 'undefined')
      window.dispatchEvent(new CustomEvent(`weld-feedback:${event}`, { detail }));
  }

  private consent(): { screenshot: boolean; log: boolean } {
    try {
      const v = JSON.parse(this.kv.get(CONSENT_KEY) ?? 'null');
      if (v && typeof v.screenshot === 'boolean' && typeof v.log === 'boolean') return v;
    } catch {
      /* defaults */
    }
    return { screenshot: true, log: true };
  }

  private async metadata(stamp: BuildStamp | null): Promise<ReportMetadata> {
    const nav = typeof navigator !== 'undefined' ? navigator : undefined;
    return cleanMetadata({
      os: nav ? osName(nav.userAgent) : undefined,
      gpu: await gpuName(),
      url: typeof location !== 'undefined' ? pageUrl(location.href) : undefined,
      locale: nav?.language,
      engine_version: this.opts.engineVersion,
      config: stamp?.config,
      custom: { ...this.context },
    });
  }

  /** Capture (screenshot first, before the dialog covers the game), then show the dialog. */
  async open(o: OpenOptions = {}): Promise<void> {
    if (this.openDialog) return;
    const shot = this.opts.canvas ? screenshot(this.opts.canvas, this.opts.beforeCapture) : Promise.resolve(null);
    const client = await (this.ready ?? this.init());
    const stamp = client.opts.stamp;
    const [png, metadata] = await Promise.all([shot, this.metadata(stamp)]);
    this.openDialog = showDialog(
      document,
      {
        gameName: this.opts.gameName ?? stamp?.game_name ?? document.title ?? 'this game',
        dev: client.dev,
        publicPage: !!this.opts.publicPage && !client.dev,
        screenshot: png,
        log: this.ring.text(),
        metadata,
        consent: this.consent(),
        title: o.title,
        text: o.text,
        skin: this.skin,
        privacyUrl: this.opts.privacyUrl,
      },
      {
        submit: (d: Draft) => this.submit(client, d),
        retry: (id: string) => this.retry(client, id),
        rememberConsent: (c) => this.kv.set(CONSENT_KEY, JSON.stringify(c)),
        closed: () => {
          this.openDialog = null;
          this.emit('closed');
        },
      },
    );
    this.emit('opened');
  }

  private async submit(client: FeedbackClient, d: Draft): Promise<Outcome> {
    const r = await client.submit(d);
    if (r.status === 'sent' || r.status === 'dev_sent') this.emit('sent', { report_id: r.report_id, status: r.status });
    else if (r.status === 'queued') {
      this.emit('queued', { report_id: r.report_id, code: r.code });
      void this.schedule();
    } else
      this.emit('failed', {
        report_id: r.report_id,
        status: r.status,
        code: r.status === 'dropped' ? r.code : undefined,
        message: r.status === 'dropped' ? r.message : undefined,
      });
    return r;
  }

  /** The dialog's Retry: one queued report, now. */
  private async retry(client: FeedbackClient, id: string): Promise<Outcome | null> {
    const r = await client.retry(id);
    if (r?.status === 'sent') this.emit('sent', { report_id: r.report_id, status: r.status });
    await this.schedule();
    return r;
  }

  /** Send queued reports that are due, then wait for the next one. */
  async flush(): Promise<Outcome[]> {
    const c = this.client ?? (await this.ready);
    if (!c || c.dev) return [];
    const out = await c.flush();
    for (const r of out) if (r.status === 'sent') this.emit('sent', { report_id: r.report_id, status: r.status });
    await this.schedule();
    return out;
  }

  private async schedule(): Promise<void> {
    const c = this.client;
    if (!c) return;
    const due = await c.nextDue();
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (due !== null) this.timer = setTimeout(() => void this.flush(), Math.max(1_000, due - Date.now()));
  }

  /** Delete this player's reports ("Delete my reports"). */
  async forget(): Promise<boolean> {
    const c = this.client ?? (await this.ready);
    return c ? c.forget() : false;
  }

  /** Close the dialog if it's open. */
  close(): void {
    this.openDialog?.close();
  }

  /** Stop: put the console back, stop timers (tests, hot reload). */
  dispose(): void {
    this.undoConsole?.();
    this.undoConsole = null;
    if (this.timer) clearTimeout(this.timer);
    if (typeof window !== 'undefined') window.removeEventListener('online', this.onOnline);
    this.close();
  }
}

/** The library: one per page. Its log tail starts now, before the game logs anything. */
export const WeldFeedback = new Feedback();
WeldFeedback.captureLog();
export { Feedback };
