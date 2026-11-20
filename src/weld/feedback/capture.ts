// Capture: the console ring buffer, the canvas screenshot and the metadata (design §3.5,
// three.js). Everything is capped here, before sealing (contract §7).
import { redact } from './redact';
import {
  CUSTOM_FIELDS_MAX,
  CUSTOM_KEY_MAX,
  CUSTOM_VALUE_MAX,
  LOG_MAX_BYTES,
  META_FIELD_MAX,
  METADATA_KEYS,
  SCREENSHOT_MAX_BYTES,
  SCREENSHOT_QUALITY,
  SCREENSHOT_SEND_PX,
  type ReportMetadata,
} from './types';

const enc = new TextEncoder();
const LINE_MAX = 2_000;

/** The newest console lines that fit in `LOG_MAX_BYTES` (UTF-8, with newlines). */
export class LogRing {
  private lines: string[] = [];
  private bytes = 0;
  constructor(private readonly max = LOG_MAX_BYTES) {}

  push(line: string): void {
    const l = line.length > LINE_MAX ? line.slice(0, LINE_MAX) : line;
    const n = enc.encode(l).length + 1;
    if (n > this.max) return;
    this.lines.push(l);
    this.bytes += n;
    while (this.bytes > this.max) this.bytes -= enc.encode(this.lines.shift()!).length + 1;
  }

  /** The tail, redacted line by line (redaction may grow a line, so it's re-capped). */
  text(): string {
    const out: string[] = [];
    let bytes = 0;
    for (let i = this.lines.length - 1; i >= 0; i--) {
      const l = redact(this.lines[i]!);
      const n = enc.encode(l).length + 1;
      if (bytes + n > this.max) break;
      out.unshift(l);
      bytes += n;
    }
    return out.length ? out.join('\n') + '\n' : '';
  }

  clear(): void {
    this.lines = [];
    this.bytes = 0;
  }
}

function fmt(a: unknown): string {
  if (typeof a === 'string') return a;
  if (a instanceof Error) return `${a.name}: ${a.message}${a.stack ? `\n${a.stack}` : ''}`;
  try {
    return JSON.stringify(a) ?? String(a);
  } catch {
    return String(a);
  }
}

const LEVELS = ['debug', 'log', 'info', 'warn', 'error'] as const;

/** Tee the console and uncaught errors into `ring`. Returns the undo. */
export function captureConsole(ring: LogRing, target: Console = console, win?: Window): () => void {
  const orig: Partial<Record<(typeof LEVELS)[number], (...a: unknown[]) => void>> = {};
  for (const lvl of LEVELS) {
    const f = target[lvl];
    if (typeof f !== 'function') continue;
    orig[lvl] = f;
    target[lvl] = (...args: unknown[]) => {
      try {
        ring.push(`${new Date().toISOString()} ${lvl.toUpperCase()} ${args.map(fmt).join(' ')}`);
      } catch {
        /* never break the game's logging */
      }
      f.apply(target, args);
    };
  }
  const onError = (e: ErrorEvent) =>
    ring.push(`${new Date().toISOString()} ERROR uncaught ${fmt(e.error ?? e.message)}`);
  const onRejection = (e: PromiseRejectionEvent) =>
    ring.push(`${new Date().toISOString()} ERROR unhandled rejection ${fmt(e.reason)}`);
  win?.addEventListener('error', onError);
  win?.addEventListener('unhandledrejection', onRejection);
  return () => {
    for (const lvl of LEVELS) if (orig[lvl]) target[lvl] = orig[lvl]!;
    win?.removeEventListener('error', onError);
    win?.removeEventListener('unhandledrejection', onRejection);
  };
}

/** gzip with CompressionStream. */
export async function gzip(data: Uint8Array): Promise<Uint8Array> {
  const s = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

/** Scale (w, h) so the long side is at most `max`. */
export function fit(w: number, h: number, max = SCREENSHOT_SEND_PX): [number, number] {
  const long = Math.max(w, h);
  if (long <= max) return [w, h];
  const k = max / long;
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
}

/**
 * A JPEG of `source` (the game's canvas), long side ≤ 1920 px, quality 0.85, under 2 MB
 * (quality, then size, step down until it fits). `beforeCapture` runs synchronously first: a
 * three.js game renders a frame there, so a WebGL canvas without `preserveDrawingBuffer` is
 * read in the same task. `null` when the canvas can't be read (tainted, no 2D context).
 */
export async function screenshot(
  source: CanvasImageSource & { width: number; height: number },
  beforeCapture?: () => void,
  doc: Document = document,
): Promise<Uint8Array | null> {
  try {
    let [w, h] = fit(source.width, source.height);
    const c = doc.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    beforeCapture?.();
    ctx.drawImage(source, 0, 0, w, h);
    let q = SCREENSHOT_QUALITY;
    for (let i = 0; i < 8; i++) {
      const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', q));
      if (!blob) return null;
      if (blob.size <= SCREENSHOT_MAX_BYTES) return new Uint8Array(await blob.arrayBuffer());
      if (q > 0.5) q -= 0.15;
      else {
        [w, h] = [Math.round(w * 0.75), Math.round(h * 0.75)];
        const d = doc.createElement('canvas');
        d.width = w;
        d.height = h;
        d.getContext('2d')?.drawImage(c, 0, 0, w, h);
        c.width = w;
        c.height = h;
        ctx.drawImage(d, 0, 0);
      }
    }
    return null;
  } catch {
    return null;
  }
}

/** The OS from the user agent (name only; versions on the web are unreliable). */
export function osName(ua: string): string | undefined {
  if (/iPhone|iPad|iPod/.test(ua)) return 'iOS';
  if (/Android/.test(ua)) return 'Android';
  if (/Windows/.test(ua)) return 'Windows';
  if (/Mac OS X|Macintosh/.test(ua)) return 'macOS';
  if (/CrOS/.test(ua)) return 'ChromeOS';
  if (/Linux/.test(ua)) return 'Linux';
  return undefined;
}

/** The GPU: WebGPU adapter info, else the WebGL renderer string. */
export async function gpuName(doc: Document = document, nav: Navigator = navigator): Promise<string | undefined> {
  try {
    const gpu = (nav as Navigator & { gpu?: { requestAdapter(): Promise<{ info?: Record<string, string> } | null> } })
      .gpu;
    const a = await gpu?.requestAdapter();
    const i = a?.info;
    if (i) {
      const s = [i.vendor, i.architecture, i.description].filter(Boolean).join(' ').trim();
      if (s) return s;
    }
  } catch {
    /* fall through to WebGL */
  }
  try {
    const gl = doc.createElement('canvas').getContext('webgl') as WebGLRenderingContext | null;
    if (!gl) return undefined;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const r = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    return typeof r === 'string' && r ? r : undefined;
  } catch {
    return undefined;
  }
}

/** The page URL without query or fragment. */
export function pageUrl(href: string): string | undefined {
  try {
    const u = new URL(href);
    return `${u.origin}${u.pathname}`;
  } catch {
    return undefined;
  }
}

const CUSTOM_KEY = /^[A-Za-z0-9_.-]{1,64}$/;

/** Cap and redact metadata (`ReportMetadata::problems` never fires on what this returns). */
export function cleanMetadata(m: ReportMetadata): ReportMetadata {
  const cap = (s: string, n: number) => [...redact(s)].slice(0, n).join('');
  const out: ReportMetadata = {};
  for (const k of METADATA_KEYS) {
    const v = m[k];
    if (typeof v === 'string' && v.trim()) out[k] = cap(v, META_FIELD_MAX);
  }
  const custom: Record<string, string> = {};
  for (const [k, v] of Object.entries(m.custom ?? {})) {
    if (Object.keys(custom).length >= CUSTOM_FIELDS_MAX) break;
    if (!CUSTOM_KEY.test(k) || k.length > CUSTOM_KEY_MAX) continue;
    custom[k] = cap(String(v), CUSTOM_VALUE_MAX);
  }
  if (Object.keys(custom).length) out.custom = custom;
  return out;
}
