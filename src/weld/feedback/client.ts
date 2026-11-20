// Building, sealing and sending reports; the offline queue (contract §4, §5, §7; design §3.5).
import { base64, fromBase64, sha256Hex, utf8 } from './bytes';
import { LogRing, gzip } from './capture';
import { hpkeInfo, seal, type Ephemeral } from './hpke';
import { reportId, token } from './ids';
import { joinPlaintext } from './plaintext';
import { redact } from './redact';
import type { KV, QueueEntry, QueueStore } from './storage';
import {
  CONTACT_MAX,
  LIBRARY_VERSION,
  NODE_PORT,
  QUEUE_MAX_BYTES,
  QUEUE_MAX_DAYS,
  QUEUE_MAX_REPORTS,
  SCREENSHOT_MAX_BYTES,
  SEALED_MAX_BYTES,
  TEXT_MAX,
  TITLE_MAX,
  keepsReport,
  relayCode,
  type BuildStamp,
  type RelayErrorCode,
  type RelayReportPost,
  type ReportMetadata,
  type SealedAttachment,
  type SealedReport,
} from './types';

export interface ClientDeps {
  fetch: typeof fetch;
  kv: KV;
  queue: QueueStore;
  now: () => number;
  /** Solves the relay's Turnstile challenge for web builds; `null` when it couldn't. */
  turnstile: (intakeUrl: string, game: string, build: string) => Promise<string | null>;
  /** Tests only: a fixed ephemeral key. */
  ephemeral?: () => Promise<Ephemeral>;
}

export interface ClientOptions {
  /** The build stamp; `null` = a dev build. */
  stamp: BuildStamp | null;
  /** Dev builds: the game's project id (`prj_…`) when the game knows it. */
  game?: string;
  /** Dev builds: the node's loopback port. */
  nodePort?: number;
}

/** What the player wrote and chose in the dialog. */
export interface Draft {
  title?: string;
  text: string;
  email?: string;
  follow?: boolean;
  screenshot?: Uint8Array | null;
  includeScreenshot: boolean;
  log?: string;
  includeLog: boolean;
  metadata: ReportMetadata;
}

export type Outcome =
  | { status: 'sent'; report_id: string }
  | { status: 'queued'; report_id: string; code?: RelayErrorCode }
  | { status: 'revoked'; report_id: string }
  | { status: 'dropped'; report_id: string; code: RelayErrorCode; message: string }
  | { status: 'dev_sent'; report_id: string }
  | { status: 'no_node'; report_id: string; file: string };

export interface Built {
  header: SealedReport;
  plaintext: Uint8Array;
  sizes: { text: number; screenshot: number; log: number };
}

const INSTALL_KEY = 'weld-feedback:install';
const DAY = 86_400_000;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Backoff for the n-th failed try: 30 s, 1, 2, 4 … minutes, at most 6 hours. */
export const backoff = (attempts: number): number => Math.min(30_000 * 2 ** Math.max(0, attempts - 1), 6 * 3_600_000);

export class FeedbackClient {
  constructor(
    readonly opts: ClientOptions,
    private readonly deps: ClientDeps,
  ) {}

  get dev(): boolean {
    return !this.opts.stamp;
  }

  /** The install's random id and secret, made on first use; never a device identifier. */
  install(): { id: string; secret: string } {
    try {
      const v = JSON.parse(this.deps.kv.get(INSTALL_KEY) ?? 'null');
      if (v && typeof v.id === 'string' && typeof v.secret === 'string') return v;
    } catch {
      /* make a new one */
    }
    const v = { id: `inst-${token(32).toLowerCase()}`, secret: token(32) };
    this.deps.kv.set(INSTALL_KEY, JSON.stringify(v));
    return v;
  }

  /** The plaintext for a draft: redacted, capped; the log gzip-encoded. */
  async build(d: Draft, id: string = reportId(this.deps.now())): Promise<Built> {
    const s = this.opts.stamp;
    const cap = (v: string, n: number) => [...v].slice(0, n).join('');
    const text = cap(redact(d.text.trim()), TEXT_MAX);
    const title = d.title?.trim() ? cap(redact(d.title.trim()), TITLE_MAX) : undefined;
    const attachments: SealedAttachment[] = [];
    const bytes: Uint8Array[] = [];
    let shot = 0;
    let log = 0;
    if (d.includeScreenshot && d.screenshot?.length && d.screenshot.length <= SCREENSHOT_MAX_BYTES) {
      attachments.push({
        role: 'screenshot',
        content_type: 'image/jpeg',
        size: d.screenshot.length,
        sha256: await sha256Hex(d.screenshot),
      });
      bytes.push(d.screenshot);
      shot = d.screenshot.length;
    }
    const logText = d.includeLog && d.log ? capLog(d.log) : '';
    if (logText) {
      const raw = utf8(logText);
      const gz = await gzip(raw);
      attachments.push({
        role: 'log',
        content_type: 'text/plain; charset=utf-8',
        encoding: 'gzip',
        size: gz.length,
        sha256: await sha256Hex(gz),
      });
      bytes.push(gz);
      log = raw.length;
    }
    const inst = this.install();
    const notify = !!d.email?.trim();
    const header: SealedReport = {
      schema: 1,
      report_id: id,
      kind: 'player_report',
      game: s?.game ?? this.opts.game ?? '',
      build: s?.build,
      commit: s?.commit,
      platform: s?.platform ?? 'web',
      install: { id_hash: await sha256Hex(inst.id), secret_hash: await sha256Hex(inst.secret) },
      title,
      text,
      metadata: d.metadata,
      attachments,
      consent: {
        screenshot: attachments.some((a) => a.role === 'screenshot'),
        log: attachments.some((a) => a.role === 'log'),
        crashes: 'ask',
        notify,
        follow: notify && !!d.follow,
      },
      library: { engine: 'web', version: LIBRARY_VERSION },
      created_at: new Date(this.deps.now()).toISOString().replace(/\.\d{3}Z$/, 'Z'),
    };
    const plaintext = joinPlaintext(header, bytes);
    return { header, plaintext, sizes: { text: [...text].length, screenshot: shot, log } };
  }

  /**
   * Build within the sealed cap: the log goes first, then the screenshot, when the body would
   * be over 3 MB.
   */
  async buildCapped(d: Draft): Promise<Built> {
    const id = reportId(this.deps.now());
    const over = (b: Built) => b.plaintext.length + 32 + 16 > SEALED_MAX_BYTES;
    let b = await this.build(d, id);
    if (over(b) && d.includeLog) b = await this.build((d = { ...d, includeLog: false }), id);
    if (over(b) && d.includeScreenshot) b = await this.build({ ...d, includeScreenshot: false }, id);
    return b;
  }

  /** Send a report now, or queue it; dev builds go to the local node. */
  async submit(d: Draft): Promise<Outcome> {
    const b = await this.buildCapped(d);
    const id = b.header.report_id;
    const s = this.opts.stamp;
    if (!s) return this.sendDev(b);
    const email = d.email?.trim();
    const sealed = await seal(
      fromBase64(s.intake.hub_key),
      hpkeInfo(s.game, s.build),
      utf8(id),
      b.plaintext,
      this.deps.ephemeral ? await this.deps.ephemeral() : undefined,
    );
    const post: RelayReportPost = {
      report_id: id,
      game: s.game,
      build: s.build,
      sizes: { sealed: sealed.length, ...b.sizes },
      sealed: base64(sealed),
      contact: email && EMAIL.test(email) && email.length <= CONTACT_MAX ? { email, follow: !!d.follow } : undefined,
    };
    const now = this.deps.now();
    const entry: QueueEntry = {
      id,
      url: s.intake.url,
      key: s.intake.key,
      build: s.build,
      turnstile: !!s.intake.turnstile,
      post,
      bytes: post.sealed.length + 512,
      created_at: now,
      attempts: 0,
      next_at: now,
    };
    const r = await this.send(entry);
    if (r.status === 'queued') await this.enqueue(entry);
    return r;
  }

  /** One try at the relay. Keeps nothing itself: the caller queues on `queued`. */
  private async send(e: QueueEntry): Promise<Outcome> {
    const id = e.id;
    const body: RelayReportPost = { ...e.post };
    if (e.turnstile) {
      const t = await this.deps.turnstile(e.url, e.post.game, e.build);
      if (!t) {
        // Couldn't reach the check (#984): keep it, and back off like a failed fetch so the
        // queue doesn't open a frame every second.
        e.attempts++;
        e.next_at = this.deps.now() + backoff(e.attempts);
        return { status: 'queued', report_id: id, code: 'turnstile_required' };
      }
      body.turnstile = t;
    }
    let res: Response;
    try {
      res = await this.deps.fetch(`${e.url.replace(/\/+$/, '')}/reports`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Intake ${e.key}` },
        body: JSON.stringify(body),
      });
    } catch {
      e.attempts++;
      e.next_at = this.deps.now() + backoff(e.attempts);
      return { status: 'queued', report_id: id, code: 'unavailable' };
    }
    if (res.ok) return { status: 'sent', report_id: id };
    let code: RelayErrorCode;
    let message = '';
    try {
      const j = await res.json();
      code = relayCode(j?.error?.code);
      message = typeof j?.error?.message === 'string' ? j.error.message : '';
    } catch {
      code = res.status === 503 ? 'unavailable' : res.status === 429 ? 'rate_limited' : res.status === 410 ? 'revoked' : 'other';
    }
    if (code === 'revoked') {
      await this.emptyBuild(e.build);
      return { status: 'revoked', report_id: id };
    }
    if (keepsReport(code)) {
      e.attempts++;
      const ra = Number(res.headers.get('Retry-After'));
      e.next_at = this.deps.now() + (Number.isFinite(ra) && ra > 0 ? ra * 1000 : backoff(e.attempts));
      return { status: 'queued', report_id: id, code };
    }
    return { status: 'dropped', report_id: id, code, message };
  }

  private async sendDev(b: Built): Promise<Outcome> {
    const id = b.header.report_id;
    const file = devFile(b);
    let res: Response;
    try {
      res = await this.deps.fetch(`http://127.0.0.1:${this.opts.nodePort ?? NODE_PORT}/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: b.plaintext as BodyInit,
      });
    } catch {
      return { status: 'no_node', report_id: id, file };
    }
    if (res.ok) return { status: 'dev_sent', report_id: id };
    if (res.status === 404) return { status: 'no_node', report_id: id, file };
    let message = `the node answered ${res.status}`;
    try {
      const j = await res.json();
      if (typeof j?.message === 'string') message = j.message;
      else if (typeof j?.error?.message === 'string') message = j.error.message;
    } catch {
      /* keep the status */
    }
    return { status: 'dropped', report_id: id, code: 'other', message };
  }

  /** Keep a report for later: at most 10 reports and 20 MB (oldest go first). */
  private async enqueue(e: QueueEntry): Promise<void> {
    await this.deps.queue.put(e);
    const all = (await this.deps.queue.all()).sort((a, b) => a.created_at - b.created_at);
    let bytes = all.reduce((n, x) => n + x.bytes, 0);
    let count = all.length;
    for (const x of all) {
      if (count <= QUEUE_MAX_REPORTS && bytes <= QUEUE_MAX_BYTES) break;
      await this.deps.queue.delete(x.id);
      count--;
      bytes -= x.bytes;
    }
  }

  private async emptyBuild(build: string): Promise<void> {
    for (const x of await this.deps.queue.all()) if (x.build === build) await this.deps.queue.delete(x.id);
  }

  /** Send what's due in the queue (on load, when the network comes back, on a timer). */
  async flush(): Promise<Outcome[]> {
    const now = this.deps.now();
    const out: Outcome[] = [];
    const all = (await this.deps.queue.all()).sort((a, b) => a.created_at - b.created_at);
    const revoked = new Set<string>();
    for (const e of all) {
      if (now - e.created_at > QUEUE_MAX_DAYS * DAY) {
        await this.deps.queue.delete(e.id);
        continue;
      }
      if (revoked.has(e.build) || e.next_at > now) continue;
      const r = await this.send(e);
      out.push(r);
      if (r.status === 'queued') await this.deps.queue.put(e);
      else if (r.status === 'revoked') revoked.add(e.build);
      else await this.deps.queue.delete(e.id);
    }
    return out;
  }

  /** Try one queued report again now, whatever its backoff (the dialog's Retry). `null` when
   * it's no longer queued (sent by a flush meanwhile, or dropped). */
  async retry(id: string): Promise<Outcome | null> {
    const e = (await this.deps.queue.all()).find((x) => x.id === id);
    if (!e) return null;
    const r = await this.send(e);
    if (r.status === 'queued') await this.deps.queue.put(e);
    else if (r.status !== 'revoked') await this.deps.queue.delete(e.id);
    return r;
  }

  /** When the next queued report is due (ms since the epoch), or null. */
  async nextDue(): Promise<number | null> {
    const all = await this.deps.queue.all();
    return all.length ? Math.min(...all.map((e) => e.next_at)) : null;
  }

  /** "Delete my reports" (contract §5.1 `POST /installs/forget`). Stamped builds only. */
  async forget(): Promise<boolean> {
    const s = this.opts.stamp;
    if (!s) return false;
    const i = this.install();
    try {
      const r = await this.deps.fetch(`${s.intake.url.replace(/\/+$/, '')}/installs/forget`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ game: s.game, install_id: i.id, install_secret: i.secret }),
      });
      if (!r.ok) return false;
    } catch {
      return false;
    }
    await this.emptyBuild(s.build);
    this.deps.kv.remove(INSTALL_KEY);
    return true;
  }
}

/** The newest lines within 512 KB, redacted (the ring did it already; a game's own log may not have). */
function capLog(log: string): string {
  const ring = new LogRing();
  const lines = log.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  for (const l of lines) ring.push(l);
  return ring.text();
}

/** A dev report as a file the player can keep when no node is running: the header and the
 * attachments, base64. */
function devFile(b: Built): string {
  const n = new DataView(b.plaintext.buffer, b.plaintext.byteOffset).getUint32(0, false);
  let at = 4 + n;
  const attachments = b.header.attachments.map((a) => {
    const bytes = b.plaintext.subarray(at, at + a.size);
    at += a.size;
    return { ...a, base64: base64(bytes) };
  });
  return JSON.stringify({ ...b.header, attachments }, null, 2);
}

