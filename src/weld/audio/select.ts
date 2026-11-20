import type { RuntimeEntry, RuntimeSlot } from './data';

/** What a slot remembers between plays. */
export interface SelectionState {
  /** Entry indexes played, most recent last (at most `max(no_repeat, 1)` kept). */
  recent: number[];
  /** When the slot last played (ms), or null. */
  lastPlayMs: number | null;
}

export type SilentReason = 'empty' | 'cooldown';

export type Selection = { index: number } | { silent: SilentReason };

export function newSelectionState(): SelectionState {
  return { recent: [], lastPlayMs: null };
}

/** A sub-pool's weight (default 1; non-finite or ≤ 0 counts as 1). */
export function entryWeight(slot: RuntimeSlot, e: RuntimeEntry): number {
  if (e.sub_pool == null) return 1;
  const w = slot.sub_pools.find((p) => p.name === e.sub_pool)?.weight;
  return typeof w === 'number' && Number.isFinite(w) && w > 0 ? w : 1;
}

/**
 * Pick the entry a play of `slot` uses: Weld's contract `docs/contracts/audio.md` §11.3, the
 * same algorithm as `weld_spec::audio_runtime::select_entry` (the test vectors pin it).
 * `draw` is one uniform number in [0, 1); pitch and volume spread draw after it.
 */
export function selectEntry(
  slot: RuntimeSlot,
  state: SelectionState,
  subPool: string | null | undefined,
  nowMs: number,
  draw: number,
): Selection {
  if (slot.entries.length === 0) return { silent: 'empty' };
  const cd = slot.select.cooldown_ms;
  if (cd > 0 && state.lastPlayMs != null && Math.max(0, nowMs - state.lastPlayMs) < cd) {
    return { silent: 'cooldown' };
  }
  const entries = [...slot.entries].sort((a, b) => a.index - b.index);
  const inSub = subPool != null ? entries.filter((e) => e.sub_pool === subPool) : [];
  let cands = inSub.length > 0 ? inSub : entries;
  const window = Math.min(slot.select.no_repeat, Math.max(0, cands.length - 1));
  const banned = state.recent.slice(state.recent.length - window).reverse();
  if (window > 0) cands = cands.filter((e) => !banned.includes(e.index));
  const total = cands.reduce((s, e) => s + entryWeight(slot, e), 0);
  const target = Math.min(1, Math.max(0, draw)) * total;
  let run = 0;
  let pick = cands[cands.length - 1]!.index;
  for (const e of cands) {
    run += entryWeight(slot, e);
    if (run > target) {
      pick = e.index;
      break;
    }
  }
  state.recent.push(pick);
  const keep = Math.max(slot.select.no_repeat, 1);
  while (state.recent.length > keep) state.recent.shift();
  state.lastPlayMs = nowMs;
  return { index: pick };
}
