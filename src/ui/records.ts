import { fmt, pct } from './format';

/**
 * The records of web/sheep/lib/sheep-score-ui.js, without the DOM: bests per exact course
 * (RM1–RM3), the run history (RC1), bests per flock-size band (RC2) and the award / challenge
 * collection (RC3), all in localStorage. Every access is guarded: a browser that refuses storage
 * just shows nothing saved (reads return null). Tested in Node with a fake storage.
 */
export interface KV {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const STORE = 'sheep.best.v1';

/** Settings that pick WHICH course is played (part of the key or drawn from the seed): changing them is not "tuning". */
export const EXEMPT = new Set(['goal', 'seed', 'randomSeedOnLoad', 'sheepCount', 'mode', 'obstacleFreq', 'obstacleRandom', 'spawnLayout', 'course', 'driveGateMax']);

type Params = Record<string, unknown>;

/** A snapshot of every setting that must stay at its default for a best to count (owner Q87). */
export function snapshotDefaults(params: Params): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(params)) if (k !== 'debug' && !EXEMPT.has(k)) out[k] = JSON.stringify(v);
  return out;
}

export function isTuned(snapshot: Record<string, string>, params: Params): boolean {
  for (const k of Object.keys(snapshot)) if (JSON.stringify(params[k]) !== snapshot[k]) return true;
  return false;
}

export interface Best {
  total: number;
  rank: string;
  wave?: number;
  date: string;
}
export interface HistoryRun {
  t: number;
  date: string;
  mode: string;
  sheep: number;
  total: number;
  percent: number | null;
  rank: string;
  grades: Record<string, string>;
  bust: boolean;
  won: boolean;
  tuned: boolean;
  earned: string[];
}
export interface BandBest {
  percent: number | null;
  total: number;
  rank: string;
  date: string;
}

/** What the end card needs from a finished run (a subset of sim.score()). */
export interface RunScore {
  mode: string;
  total: number;
  percent: number | null;
  wave: number;
  bust: boolean;
  won: boolean;
  rank: { name: string } | null;
  awards: string[];
  jackpots: string[];
  objectives: { id: string; state: string }[];
  specials: string[];
  categories: Record<string, { grade: string }>;
}

export interface RecordResult {
  firsts: string[];
  band: string;
  bandNew: boolean;
}

export class Records {
  constructor(
    private readonly kv: KV | null,
    readonly page: string,
  ) {}

  private read<T>(key: string, fallback: T): T | null {
    try {
      if (!this.kv) return null;
      const v: unknown = JSON.parse(this.kv.getItem(key) || 'null');
      return v === null || typeof v !== 'object' ? fallback : (v as T);
    } catch {
      return null;
    }
  }

  private write(key: string, v: unknown): boolean {
    try {
      if (!this.kv) return false;
      this.kv.setItem(key, JSON.stringify(v));
      return true;
    } catch {
      return false;
    }
  }

  readonly keys = {
    history: () => `sheep.history.v1.${this.page}`,
    band: () => `sheep.bandBest.v1.${this.page}`,
    collection: () => `sheep.collection.v1.${this.page}`,
  };

  readBests(): Record<string, Best> | null {
    return this.read<Record<string, Best>>(STORE, {});
  }

  writeBests(b: Record<string, Best>): boolean {
    return this.write(STORE, b);
  }

  /** One key per exact course: page, mode, seed, the layout and flock it started with, its obstacles. */
  courseKey(mode: string, seed: number, layout0: string, flock: number, obstacleGroups0: number): string {
    return [this.page, mode, seed, layout0, flock, obstacleGroups0].join('|');
  }

  bestFor(key: string): Best | null {
    const b = this.readBests();
    return b ? (b[key] ?? null) : null;
  }

  readHistory(): HistoryRun[] | null {
    const h = this.read<{ v: number; runs: HistoryRun[] }>(this.keys.history(), { v: 1, runs: [] });
    return h && h.v === 1 && Array.isArray(h.runs) ? h.runs : h === null ? null : [];
  }

  readBand(): Record<string, BandBest> | null {
    const b = this.read<{ v: number; best: Record<string, BandBest> }>(this.keys.band(), { v: 1, best: {} });
    return b && b.v === 1 && b.best ? b.best : b === null ? null : {};
  }

  readCollection(): Record<string, number> | null {
    const c = this.read<{ v: number; n: Record<string, number> }>(this.keys.collection(), { v: 1, n: {} });
    return c && c.v === 1 && c.n ? c.n : c === null ? null : {};
  }

  /**
   * Save a finished run (once, when the card first shows): history always, band best and the
   * collection only when untuned. Returns what the card says about them.
   */
  record(sc: RunScore, flock: number, band: string, tuned: boolean, historyMax: number, now = new Date()): RecordResult {
    const out: RecordResult = { firsts: [], band: '', bandNew: false };
    const waves = sc.mode === 'waves';
    const today = now.toISOString().slice(0, 10);
    const earned = ([] as string[]).concat(sc.awards, sc.jackpots, sc.objectives.filter((o) => o.state === 'met').map((o) => o.id), Array.from(new Set(sc.specials)));
    const hist = this.readHistory();
    if (hist) {
      hist.unshift({
        t: now.getTime(), date: today, mode: sc.mode, sheep: flock, total: sc.total, percent: sc.percent,
        rank: waves ? `${sc.wave} waves` : sc.bust ? 'Bust' : sc.rank ? sc.rank.name : '',
        grades: Object.fromEntries(Object.entries(sc.categories).map(([k, v]) => [k, v.grade])), bust: sc.bust, won: sc.won, tuned, earned,
      });
      hist.length = Math.min(hist.length, Math.max(0, Math.round(historyMax)));
      this.write(this.keys.history(), { v: 1, runs: hist });
    }
    if (tuned) return out;
    const bands = this.readBand();
    if (bands) {
      const key = `${sc.mode}:${band}`;
      const old = bands[key];
      const val = waves ? sc.total : sc.percent || 0;
      const was = old ? (waves ? old.total : (old.percent ?? 0)) : -1;
      const show = (v: number) => (waves ? fmt(v) : pct(v));
      if (val > was && sc.total > 0) {
        bands[key] = { percent: sc.percent, total: sc.total, rank: sc.rank ? sc.rank.name : '', date: today };
        if (this.write(this.keys.band(), { v: 1, best: bands })) {
          out.bandNew = true;
          out.band = `New ${band}-flock best: ${show(val)}${old ? ` (was ${show(was)})` : ''}`;
        }
      } else if (old) out.band = `${band}-flock best ${show(was)}`;
    }
    const col = this.readCollection();
    if (col) {
      for (const id of earned) {
        if (!col[id]) out.firsts.push(id);
        col[id] = (col[id] || 0) + 1;
      }
      if (earned.length) this.write(this.keys.collection(), { v: 1, n: col });
    }
    return out;
  }
}

/** small / medium / large flock (RC2). */
export const bandOf = (n: number, smallMax: number, mediumMax: number): string => (n <= smallMax ? 'small' : n <= mediumMax ? 'medium' : 'large');

/** The browser's localStorage, or null when touching it throws (private modes, blocked storage). */
export function browserStorage(): KV | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
