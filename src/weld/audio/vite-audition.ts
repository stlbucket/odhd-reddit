import { existsSync, readFileSync, statSync } from 'node:fs';
import { isAbsolute, join, normalize, sep } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin, ViteDevServer } from 'vite';

/**
 * The dev server's side of `weld audio audition` (#974): a Vite plugin for the game's
 * `vite.config.ts` (dev server only; a build never includes it):
 *
 *   import { weldAudition } from './src/weld/audio/vite-audition';
 *   plugins: [weldAudition()],
 *
 * Weld encodes the version into a temporary overlay folder outside the game (`audio/…` with a
 * `weld-audio.json` whose slot points at the version's files) and posts it here; the plugin
 * serves the overlay's files over `public/audio/` and tells the open page
 * (`weld:audio-audition`, see `./devAudition`), which swaps the data in and plays. Restore
 * drops the overlay and the page reloads the game's own data. The game's files never change.
 *
 * Routes under `/__weld/audio/`: `GET status`, `POST audition`, `POST restore`, `POST ack`
 * (the page's answer). POSTs need the `x-weld-audition: 1` header, which a page of another
 * origin can't send without CORS (never allowed here), so a website can't point it elsewhere.
 */
export const ROUTE = '/__weld/audio';
export const EVENT = 'weld:audio-audition';
export const HEADER = 'x-weld-audition';

const TYPES: Record<string, string> = {
  '.webm': 'audio/webm',
  '.m4a': 'audio/mp4',
  '.json': 'application/json',
  '.wav': 'audio/wav',
};

export interface AuditionState {
  overlay: string | null;
  ack: { seq: number; ok: boolean; note?: string } | null;
}

/** The overlay file for a request path (`/audio/…`), or null: never outside the overlay. */
export function overlayFile(overlay: string | null, url: string | undefined): string | null {
  if (!overlay || !url) return null;
  let path: string;
  try {
    path = decodeURIComponent(url.split('?')[0]!.split('#')[0]!);
  } catch {
    return null;
  }
  if (!path.startsWith('/audio/')) return null;
  const rel = normalize(path.slice(1));
  if (rel.startsWith('..') || isAbsolute(rel)) return null;
  const file = join(overlay, rel);
  if (!file.startsWith(normalize(overlay) + sep)) return null;
  try {
    return existsSync(file) && statSync(file).isFile() ? file : null;
  } catch {
    return null;
  }
}

function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    let text = '';
    req.on('data', (c: Buffer) => {
      text += c.toString();
      if (text.length > 65536) req.destroy();
    });
    req.on('end', () => {
      try {
        const v: unknown = JSON.parse(text || '{}');
        resolve(v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

function send(res: ServerResponse, code: number, body: unknown): void {
  res.statusCode = code;
  res.setHeader('content-type', 'application/json');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(body));
}

/** The middleware, for a server's `ws.send` and client count (exported for tests). */
export function auditionMiddleware(
  ws: { send(event: string, payload: unknown): void; clients(): number },
  state: AuditionState = { overlay: null, ack: null },
) {
  return async (req: IncomingMessage, res: ServerResponse, next: () => void): Promise<void> => {
    const url = req.url ?? '';
    if (url.startsWith(`${ROUTE}/`)) {
      const what = url.slice(ROUTE.length + 1).split('?')[0];
      if (req.method === 'GET' && what === 'status') {
        return send(res, 200, { version: 1, overlay: state.overlay, clients: ws.clients(), ack: state.ack });
      }
      if (req.method !== 'POST' || req.headers[HEADER] !== '1') return send(res, 403, { error: 'refused' });
      const body = await readBody(req);
      if (what === 'audition') {
        const overlay = typeof body.overlay === 'string' ? body.overlay : '';
        if (!isAbsolute(overlay) || !existsSync(overlay)) return send(res, 400, { error: `no overlay at ${overlay}` });
        state.overlay = normalize(overlay);
        state.ack = null;
        ws.send(EVENT, { action: 'audition', data: body.data, key: body.key, entry: body.entry ?? null, seq: body.seq });
        return send(res, 200, { ok: true, clients: ws.clients() });
      }
      if (what === 'restore') {
        state.overlay = null;
        state.ack = null;
        ws.send(EVENT, { action: 'restore', data: body.data ?? 'audio/weld-audio.json', seq: body.seq });
        return send(res, 200, { ok: true, clients: ws.clients() });
      }
      if (what === 'ack') {
        state.ack = { seq: Number(body.seq), ok: body.ok === true, ...(typeof body.note === 'string' ? { note: body.note } : {}) };
        return send(res, 200, { ok: true });
      }
      return send(res, 404, { error: `no ${what}` });
    }
    const file = overlayFile(state.overlay, url);
    if (file) {
      const ext = file.slice(file.lastIndexOf('.'));
      res.statusCode = 200;
      res.setHeader('content-type', TYPES[ext] ?? 'application/octet-stream');
      res.setHeader('cache-control', 'no-store');
      res.end(readFileSync(file));
      return;
    }
    next();
  };
}

/** The Vite plugin (dev server only). */
export function weldAudition(): Plugin {
  return {
    name: 'weld-audition',
    apply: 'serve',
    configureServer(server: ViteDevServer) {
      const ws = {
        send: (event: string, payload: unknown) => server.ws.send(event, payload),
        clients: () => (server.ws as unknown as { clients: Set<unknown> }).clients?.size ?? 0,
      };
      server.middlewares.use(auditionMiddleware(ws));
    },
  };
}
