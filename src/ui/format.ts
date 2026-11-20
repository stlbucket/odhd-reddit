/**
 * Pure helpers shared by the HUD, the score card, the pad and the demo line (ported from
 * web/sheep/lib/sheep-score-ui.js, sheep-pad-ui.js and 3d.html §3). DOM-free: tested in Node.
 */

/** 12345.6 → "12,346". */
export const fmt = (n: number): string => Math.round(n).toLocaleString('en-US');

/** Seconds → "m:ss" (never negative). */
export function clock(s: number): string {
  const v = Math.max(0, s);
  return `${Math.floor(v / 60)}:${String(Math.floor(v % 60)).padStart(2, '0')}`;
}

/** A fraction → a percent with sensible precision: 0.0123 → "1.2 %", 0.5 → "50 %", 12.3 → "1,230 %". */
export function pct(f: number): string {
  const v = f * 100;
  return `${v >= 100 ? Math.round(v).toLocaleString('en-US') : v >= 10 ? v.toFixed(0) : v.toFixed(1)} %`;
}

/** HTML-escape text going into innerHTML. */
export const esc = (s: unknown): string => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);

/** Local date → the day's seed, e.g. 2026-11-19 → 20261119 (RM4, owner Q88). */
export const dailySeed = (d: Date): number => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();

export interface FlashOpts {
  easy?: boolean;
  side?: number;
  impulse?: string;
}

/** The pad's own words for a command just given (verb + opts); `current` is the dog's command before it. */
export function commandLabel(current: string, cmd: string, opts: FlashOpts = {}): string {
  if (cmd === 'battle_stations') return 'BATTLE STATIONS';
  if (cmd === 'bark' || cmd === 'shove' || cmd === 'lean') return cmd.toUpperCase(); // the verbs of their own (owner 2026-11-19); the shepherd's COMMAND_LINES keys
  if (cmd === 'walk_on' && current === 'easy') return ({ bark: 'BARK', lean: 'LEAN' } as Record<string, string>)[opts.impulse ?? ''] ?? 'SHOVE'; // E3: walk-on from easy is an impulse
  if (cmd === 'come_by') return opts.easy ? 'COME EASY' : 'COME BY';
  if (cmd === 'away') return opts.easy ? 'AWAY EASY' : 'AWAY';
  if (cmd === 'lie_down') return (opts.side ?? 0) < 0 ? 'LEFT DOWN' : (opts.side ?? 0) > 0 ? 'RIGHT DOWN' : 'LIE DOWN';
  return ({ walk_on: 'WALK ON', easy: 'EASY', that_ll_do: "THAT'LL DO" } as Record<string, string>)[cmd] ?? "THAT'LL DO"; // an unknown verb is a recall in the sim
}

/** The demo line's name for the dog's live command. */
export const COMMAND_NAMES: Record<string, string> = { come_by: 'COME BY', away: 'AWAY', walk_on: 'WALK ON', easy: 'EASY', lie_down: 'LIE DOWN', that_ll_do: "THAT'LL DO", lean: 'LEAN' };

type Pick = string | [string, 'bark' | 'lean'];
const HOTKEYS: Record<string, { plain: Pick; shift?: Pick; alt?: Pick; altShift?: Pick }> = {
  ArrowLeft: { plain: 'come_by', shift: 'come_by_easy', alt: 'lie_down_left' },
  ArrowUp: { plain: 'walk_on', shift: 'easy', alt: ['walk_on', 'lean'], altShift: ['walk_on', 'bark'] },
  ArrowRight: { plain: 'away', shift: 'away_easy', alt: 'lie_down_right' },
  ArrowDown: { plain: 'lie_down' },
  Enter: { plain: 'that_ll_do' },
};

/** A command key → [pad command, impulse?], or null (3d.html HOTKEYS). */
export function hotkey(key: string, shift: boolean, alt: boolean): [string, 'bark' | 'lean' | undefined] | null {
  const m = HOTKEYS[key];
  if (!m) return null;
  const pick = (alt && shift && m.altShift) || (alt && m.alt) || (shift && m.shift) || m.plain;
  return Array.isArray(pick) ? [pick[0], pick[1]] : [pick, undefined];
}

/** The impulse a click carries: Shift = bark, Alt = lean. */
export const flavorOf = (ev: { shiftKey: boolean; altKey: boolean }): 'bark' | 'lean' | undefined => (ev.shiftKey ? 'bark' : ev.altKey ? 'lean' : undefined);

/** The flock-stress bar: width (0–100 %) and colour from the mean stress (0–1). */
export function stressBar(mean: number): { width: string; color: string } {
  return { width: `${(Math.min(1, mean * 2) * 100).toFixed(1)}%`, color: `rgb(${Math.round(110 + 145 * mean)},${Math.round(200 - 170 * mean)},80)` };
}
