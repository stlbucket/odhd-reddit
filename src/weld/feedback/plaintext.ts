// The plaintext (contract §4): u32 big-endian header length || header JSON || attachment bytes,
// in the header's `attachments` order.
import { concat, sha256Hex, utf8 } from './bytes';
import type { SealedReport } from './types';

/** JSON with object keys sorted and no spaces (what the fixtures use; any order is valid). */
export function canonicalJson(v: unknown): string {
  return JSON.stringify(sortKeys(v));
}

function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v).sort()) {
      const x = (v as Record<string, unknown>)[k];
      if (x !== undefined) out[k] = sortKeys(x);
    }
    return out;
  }
  return v;
}

export function joinPlaintext(header: SealedReport, attachments: Uint8Array[]): Uint8Array {
  if (attachments.length !== header.attachments.length) throw new Error('one byte array per attachment');
  const h = utf8(canonicalJson(header));
  const len = new Uint8Array(4);
  new DataView(len.buffer).setUint32(0, h.length, false);
  return concat(len, h, ...attachments);
}

/** Split and check a plaintext (sizes, sha256, no trailing bytes), like the hub's `split_plaintext`. */
export async function splitPlaintext(pt: Uint8Array): Promise<{ header: SealedReport; attachments: Uint8Array[] }> {
  if (pt.length < 4) throw new Error('too short');
  const n = new DataView(pt.buffer, pt.byteOffset, pt.byteLength).getUint32(0, false);
  if (4 + n > pt.length) throw new Error('header length past the end');
  const header = JSON.parse(new TextDecoder().decode(pt.subarray(4, 4 + n))) as SealedReport;
  let at = 4 + n;
  const attachments: Uint8Array[] = [];
  for (const a of header.attachments ?? []) {
    if (at + a.size > pt.length) throw new Error(`attachment ${a.role} past the end`);
    const b = pt.subarray(at, at + a.size);
    if ((await sha256Hex(b)) !== a.sha256) throw new Error(`attachment ${a.role}: sha256 mismatch`);
    attachments.push(b);
    at += a.size;
  }
  if (at !== pt.length) throw new Error('trailing bytes');
  return { header, attachments };
}
