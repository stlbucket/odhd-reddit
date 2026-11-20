// Where the library keeps things on the device: small values (the install id, the player's
// consent choices) in localStorage, the offline queue in IndexedDB. Both fall back to memory
// (private windows, blocked storage, tests): the dialog still works, the queue just doesn't
// outlive the page.
import type { RelayReportPost } from './types';

export interface KV {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

export function memoryKV(): KV {
  const m = new Map<string, string>();
  return {
    get: (k) => m.get(k) ?? null,
    set: (k, v) => void m.set(k, v),
    remove: (k) => void m.delete(k),
  };
}

export function localKV(): KV {
  const mem = memoryKV();
  const ls = (): Storage | null => {
    try {
      return typeof localStorage !== 'undefined' ? localStorage : null;
    } catch {
      return null;
    }
  };
  return {
    get(k) {
      try {
        return ls()?.getItem(k) ?? mem.get(k);
      } catch {
        return mem.get(k);
      }
    },
    set(k, v) {
      mem.set(k, v);
      try {
        ls()?.setItem(k, v);
      } catch {
        /* memory only */
      }
    },
    remove(k) {
      mem.remove(k);
      try {
        ls()?.removeItem(k);
      } catch {
        /* memory only */
      }
    },
  };
}

/** A sealed report waiting to be sent. Only ciphertext is kept: never the player's text. */
export interface QueueEntry {
  id: string;
  url: string;
  key: string;
  build: string;
  turnstile: boolean;
  post: RelayReportPost;
  /** Approximate bytes on disk. */
  bytes: number;
  created_at: number;
  attempts: number;
  next_at: number;
}

export interface QueueStore {
  all(): Promise<QueueEntry[]>;
  put(e: QueueEntry): Promise<void>;
  delete(id: string): Promise<void>;
}

export function memoryQueue(): QueueStore {
  const m = new Map<string, QueueEntry>();
  return {
    all: async () => [...m.values()].map((e) => structuredClone(e)),
    put: async (e) => void m.set(e.id, structuredClone(e)),
    delete: async (id) => void m.delete(id),
  };
}

const DB = 'weld-feedback';
const STORE = 'queue';

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((ok, err) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => err(r.error);
  });
}

/** IndexedDB, or memory when it isn't there. */
export function indexedQueue(): QueueStore {
  if (typeof indexedDB === 'undefined') return memoryQueue();
  const fallback = memoryQueue();
  let db: Promise<IDBDatabase | null> | null = null;
  const open = () =>
    (db ??= new Promise<IDBDatabase | null>((ok) => {
      try {
        const r = indexedDB.open(DB, 1);
        r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
        r.onsuccess = () => ok(r.result);
        r.onerror = () => ok(null);
      } catch {
        ok(null);
      }
    }));
  const tx = async (mode: IDBTransactionMode) => {
    const d = await open();
    return d ? d.transaction(STORE, mode).objectStore(STORE) : null;
  };
  return {
    async all() {
      const s = await tx('readonly');
      return s ? ((await req(s.getAll())) as QueueEntry[]) : fallback.all();
    },
    async put(e) {
      const s = await tx('readwrite');
      if (s) await req(s.put(e));
      else await fallback.put(e);
    },
    async delete(id) {
      const s = await tx('readwrite');
      if (s) await req(s.delete(id));
      else await fallback.delete(id);
    },
  };
}
